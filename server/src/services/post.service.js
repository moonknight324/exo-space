import { cacheKey, redis } from '../config/redis.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { Launch } from '../models/Launch.js';
import { Apod } from '../models/Apod.js';
import { SpaceWeather } from '../models/SpaceWeather.js';
import { NewsArticle } from '../models/NewsArticle.js';
import { ApiError } from '../utils/ApiError.js';
import { sanitizeUserText } from '../utils/sanitize.js';
import { awardPassportReward, XP_REWARDS } from './passport.service.js';

const FEED_CACHE_TTL_SECONDS = 120;
const SIGHTING_POST_TYPES = new Set(['sky_sighting', 'aurora_sighting', 'satellite_sighting']);

const TARGET_MODEL_MAP = {
  Launch,
  Apod,
  SpaceWeather,
  NewsArticle
};

async function invalidateFeedCache() {
  const keys = [1, 2, 3].map((page) => cacheKey('feed', `hot:page:${page}`));
  await redis.del(...keys).catch(() => {});
}

async function verifyPolymorphicTarget(targetModel, targetRef) {
  if (!targetModel && !targetRef) return;
  if (!targetModel || !targetRef) {
    throw ApiError.badRequest(
      'Both targetModel and targetRef must be provided together',
      [],
      'INVALID_TARGET_REF'
    );
  }

  const Model = TARGET_MODEL_MAP[targetModel];
  if (!Model) {
    throw ApiError.badRequest(`Unsupported targetModel: ${targetModel}`, [], 'INVALID_TARGET_MODEL');
  }

  const exists = await Model.exists({ _id: targetRef });
  if (!exists) {
    throw ApiError.notFound(`${targetModel} target not found`, 'TARGET_NOT_FOUND');
  }
}

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const earthRadiusKm = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((earthRadiusKm * c).toFixed(2));
}

/**
 * Creates a community post or geo-tagged sky sighting, sanitizes text,
 * links optional space entity, and awards Space Passport XP/badges.
 */
export async function createPost(userId, payload) {
  await verifyPolymorphicTarget(payload.targetModel, payload.targetRef);

  const cleanTitle = sanitizeUserText(payload.title);
  const cleanBody = sanitizeUserText(payload.body);
  if (cleanTitle.length < 3 || cleanBody.length < 1) {
    throw ApiError.badRequest('Post title and body cannot be empty after sanitization');
  }

  const isSighting = SIGHTING_POST_TYPES.has(payload.postType);
  let location;
  let kpAtSighting = payload.kpAtSighting;
  let isVerifiedSighting = false;

  if (payload.location) {
    location = {
      type: 'Point',
      coordinates: [payload.location.longitude, payload.location.latitude],
      placeName: payload.location.placeName ? sanitizeUserText(payload.location.placeName) : undefined
    };

    if (isSighting) {
      isVerifiedSighting = true;
      if (kpAtSighting === undefined) {
        const latestWeather = await SpaceWeather.findOne().sort({ timeTag: -1 }).select('kpIndex').lean();
        kpAtSighting = latestWeather?.kpIndex;
      }
    }
  }

  const post = await Post.create({
    author: userId,
    postType: payload.postType,
    title: cleanTitle,
    body: cleanBody,
    tags: payload.tags || [],
    mediaUrls: payload.mediaUrls || [],
    targetModel: payload.targetModel,
    targetRef: payload.targetRef,
    location,
    kpAtSighting,
    isVerifiedSighting
  });

  const extraBadgeCodes = [];
  if (
    isVerifiedSighting &&
    (payload.postType === 'aurora_sighting' || (kpAtSighting !== undefined && kpAtSighting >= 5))
  ) {
    extraBadgeCodes.push('AURORA_HUNTER');
  }

  const reward = await awardPassportReward(userId, {
    xpDelta: isVerifiedSighting ? XP_REWARDS.VERIFIED_SIGHTING : XP_REWARDS.POST_CREATED,
    sightingDelta: isSighting ? 1 : 0,
    extraBadgeCodes
  });

  await invalidateFeedCache();

  const populated = await Post.findById(post._id)
    .populate('author', 'username avatarUrl role passport.xp')
    .lean();

  return { post: populated, passportReward: reward };
}

/**
 * Lists visible posts with pagination, filters, and Redis caching for hot feed pages.
 */
export async function getPosts({
  page = 1,
  limit = 20,
  postType,
  tag,
  targetModel,
  targetRef,
  sort = 'latest'
} = {}) {
  const isDefaultHotFeed =
    sort === 'hot' &&
    !postType &&
    !tag &&
    !targetModel &&
    !targetRef &&
    page <= 3 &&
    limit === 20;

  if (isDefaultHotFeed) {
    const key = cacheKey('feed', `hot:page:${page}`);
    const cached = await redis.get(key);
    if (cached) {
      return { ...cached, cached: true };
    }

    const skip = (page - 1) * limit;
    const [posts, total] = await Promise.all([
      Post.find({ isHidden: false })
        .sort({ isPinned: -1, upvoteCount: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('author', 'username avatarUrl role passport.xp')
        .lean(),
      Post.countDocuments({ isHidden: false })
    ]);

    const payload = { posts, page, limit, total };
    await redis.set(key, payload, { ex: FEED_CACHE_TTL_SECONDS });
    return { ...payload, cached: false };
  }

  const filter = { isHidden: false };
  if (postType) filter.postType = postType;
  if (tag) filter.tags = tag.toLowerCase();
  if (targetModel) filter.targetModel = targetModel;
  if (targetRef) filter.targetRef = targetRef;

  const sortOrder =
    sort === 'hot'
      ? { isPinned: -1, upvoteCount: -1, createdAt: -1 }
      : { isPinned: -1, createdAt: -1 };

  const skip = (page - 1) * limit;
  const [posts, total] = await Promise.all([
    Post.find(filter)
      .sort(sortOrder)
      .skip(skip)
      .limit(limit)
      .populate('author', 'username avatarUrl role passport.xp')
      .lean(),
    Post.countDocuments(filter)
  ]);

  return { posts, page, limit, total, cached: false };
}

/**
 * Fetches a single visible post by ID.
 */
export async function getPostById(postId) {
  const post = await Post.findOne({ _id: postId, isHidden: false })
    .populate('author', 'username avatarUrl role passport.xp')
    .populate('targetRef')
    .lean();

  if (!post) {
    throw ApiError.notFound('Post not found', 'POST_NOT_FOUND');
  }

  return post;
}

/**
 * Updates a post if the caller is its author or a moderator/admin.
 */
export async function updatePost(postId, userId, userRole, updates) {
  const post = await Post.findById(postId);
  if (!post || post.isHidden) {
    throw ApiError.notFound('Post not found', 'POST_NOT_FOUND');
  }

  const isOwner = post.author.toString() === userId;
  const isStaff = userRole === 'admin' || userRole === 'moderator';
  if (!isOwner && !isStaff) {
    throw ApiError.forbidden('You do not have permission to edit this post', 'FORBIDDEN');
  }

  if (updates.title !== undefined) post.title = sanitizeUserText(updates.title);
  if (updates.body !== undefined) post.body = sanitizeUserText(updates.body);
  if (updates.tags !== undefined) post.tags = updates.tags;
  if (updates.mediaUrls !== undefined) post.mediaUrls = updates.mediaUrls;

  await post.save();
  await invalidateFeedCache();

  return Post.findById(post._id)
    .populate('author', 'username avatarUrl role passport.xp')
    .lean();
}

/**
 * Deletes a post and its comments if the caller is its author or a moderator/admin.
 */
export async function deletePost(postId, userId, userRole) {
  const post = await Post.findById(postId).select('author');
  if (!post) {
    throw ApiError.notFound('Post not found', 'POST_NOT_FOUND');
  }

  const isOwner = post.author.toString() === userId;
  const isStaff = userRole === 'admin' || userRole === 'moderator';
  if (!isOwner && !isStaff) {
    throw ApiError.forbidden('You do not have permission to delete this post', 'FORBIDDEN');
  }

  await Promise.all([
    Post.deleteOne({ _id: postId }),
    Comment.deleteMany({ postId })
  ]);
  await invalidateFeedCache();

  return { deletedId: postId };
}

/**
 * Atomically toggles the authenticated user's upvote on a post.
 */
export async function togglePostUpvote(postId, userId) {
  const existing = await Post.findOne({ _id: postId, isHidden: false }).select('_id').lean();
  if (!existing) {
    throw ApiError.notFound('Post not found', 'POST_NOT_FOUND');
  }

  let updated = await Post.findOneAndUpdate(
    { _id: postId, isHidden: false, upvotes: userId },
    { $pull: { upvotes: userId }, $inc: { upvoteCount: -1 } },
    { returnDocument: 'after' }
  )
    .select('upvoteCount')
    .lean();

  let upvoted = false;
  if (!updated) {
    updated = await Post.findOneAndUpdate(
      { _id: postId, isHidden: false, upvotes: { $ne: userId } },
      { $addToSet: { upvotes: userId }, $inc: { upvoteCount: 1 } },
      { returnDocument: 'after' }
    )
      .select('upvoteCount')
      .lean();
    upvoted = true;
  }

  await invalidateFeedCache();

  return {
    postId,
    upvoted,
    upvoteCount: Math.max(0, updated?.upvoteCount ?? 0)
  };
}

/**
 * Adds a sanitized comment (top-level or nested reply) to a post and awards XP.
 */
export async function addCommentToPost(postId, userId, { body, parentCommentId = null }) {
  const post = await Post.findOne({ _id: postId, isHidden: false }).select('_id').lean();
  if (!post) {
    throw ApiError.notFound('Post not found', 'POST_NOT_FOUND');
  }

  if (parentCommentId) {
    const parent = await Comment.findOne({
      _id: parentCommentId,
      postId,
      isHidden: false
    })
      .select('_id')
      .lean();

    if (!parent) {
      throw ApiError.notFound('Parent comment not found on this post', 'PARENT_COMMENT_NOT_FOUND');
    }
  }

  const cleanBody = sanitizeUserText(body);
  if (!cleanBody) {
    throw ApiError.badRequest('Comment body cannot be empty after sanitization');
  }

  const comment = await Comment.create({
    postId,
    author: userId,
    parentCommentId: parentCommentId || null,
    body: cleanBody
  });

  await Post.updateOne({ _id: postId }, { $inc: { commentCount: 1 } });
  const reward = await awardPassportReward(userId, { xpDelta: XP_REWARDS.COMMENT_CREATED });
  await invalidateFeedCache();

  const populated = await Comment.findById(comment._id)
    .populate('author', 'username avatarUrl role')
    .lean();

  return { comment: populated, passportReward: reward };
}

/**
 * Returns comments for a post ordered chronologically, structured into nested threads.
 */
export async function getCommentsForPost(postId, { page = 1, limit = 50 } = {}) {
  const post = await Post.findOne({ _id: postId, isHidden: false }).select('_id').lean();
  if (!post) {
    throw ApiError.notFound('Post not found', 'POST_NOT_FOUND');
  }

  const skip = (page - 1) * limit;
  const [comments, total] = await Promise.all([
    Comment.find({ postId, isHidden: false })
      .sort({ createdAt: 1 })
      .skip(skip)
      .limit(limit)
      .populate('author', 'username avatarUrl role')
      .lean(),
    Comment.countDocuments({ postId, isHidden: false })
  ]);

  const byId = new Map();
  const roots = [];

  for (const item of comments) {
    byId.set(item._id.toString(), { ...item, replies: [] });
  }

  for (const node of byId.values()) {
    const parentId = node.parentCommentId ? node.parentCommentId.toString() : null;
    if (parentId && byId.has(parentId)) {
      byId.get(parentId).replies.push(node);
    } else {
      roots.push(node);
    }
  }

  return { comments: roots, total, page, limit };
}

/**
 * Finds sky/aurora sightings within radiusKm of (lat, lng) using the 2dsphere index.
 */
export async function getNearbySightings({ lat, lng, radiusKm = 250, limit = 20 }) {
  const sightings = await Post.find({
    isHidden: false,
    location: {
      $near: {
        $geometry: {
          type: 'Point',
          coordinates: [lng, lat]
        },
        $maxDistance: radiusKm * 1000
      }
    }
  })
    .limit(limit)
    .populate('author', 'username avatarUrl role')
    .lean();

  const enriched = sightings.map((item) => {
    const [itemLng, itemLat] = item.location?.coordinates || [lng, lat];
    return {
      ...item,
      distanceKm: haversineDistanceKm(lat, lng, itemLat, itemLng)
    };
  });

  return {
    sightings: enriched,
    center: { lat, lng },
    radiusKm,
    count: enriched.length
  };
}
