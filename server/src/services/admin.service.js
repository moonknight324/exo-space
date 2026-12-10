import { cacheKey, redis } from '../config/redis.js';
import { Post } from '../models/Post.js';
import { User } from '../models/User.js';
import { SyncLog } from '../models/SyncLog.js';
import { ApiError } from '../utils/ApiError.js';
import { sanitizeUserText } from '../utils/sanitize.js';

/**
 * Hides or restores a community post for moderation.
 */
export async function moderatePostVisibility(postId, moderatorId, { isHidden = true, reason = null } = {}) {
  const cleanReason = reason ? sanitizeUserText(reason) : null;

  const updated = await Post.findByIdAndUpdate(
    postId,
    {
      $set: {
        isHidden,
        moderatedBy: moderatorId,
        moderationReason: cleanReason
      }
    },
    { returnDocument: 'after' }
  )
    .select('_id title postType isHidden moderatedBy moderationReason updatedAt')
    .lean();

  if (!updated) {
    throw ApiError.notFound('Post not found', 'POST_NOT_FOUND');
  }

  const keys = [1, 2, 3].map((page) => cacheKey('feed', `hot:page:${page}`));
  await redis.del(...keys).catch(() => {});

  return updated;
}

/**
 * Bans or unbans a user account.
 */
export async function setUserBanStatus(targetUserId, actorUser, { isBanned = true } = {}) {
  if (targetUserId === actorUser.id) {
    throw ApiError.badRequest('You cannot ban or unban your own account', [], 'CANNOT_BAN_SELF');
  }

  const target = await User.findById(targetUserId).select('username email role isBanned');
  if (!target) {
    throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  }

  if (target.role === 'admin' && actorUser.role !== 'admin') {
    throw ApiError.forbidden('Moderators cannot change ban status of an admin', 'FORBIDDEN');
  }

  target.isBanned = isBanned;
  await target.save();

  return {
    id: target._id.toString(),
    username: target.username,
    email: target.email,
    role: target.role,
    isBanned: target.isBanned
  };
}

/**
 * Lists background API sync telemetry records from SyncLog.
 */
export async function getSyncLogs({ jobName, status, page = 1, limit = 25 } = {}) {
  const filter = {};
  if (jobName) filter.jobName = jobName;
  if (status) filter.status = status;

  const skip = (page - 1) * limit;
  const [logs, total] = await Promise.all([
    SyncLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    SyncLog.countDocuments(filter)
  ]);

  return { logs, page, limit, total };
}
