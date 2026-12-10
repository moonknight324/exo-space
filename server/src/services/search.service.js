import { cacheKey, redis } from '../config/redis.js';
import { Launch } from '../models/Launch.js';
import { NewsArticle } from '../models/NewsArticle.js';
import { Post } from '../models/Post.js';

const SEARCH_CACHE_TTL_SECONDS = 60;

/**
 * Executes parallel MongoDB $text searches across Launches, NewsArticles, and Posts,
 * caching results briefly in Upstash Redis.
 */
export async function unifiedSearch({ q, limit = 10 }) {
  const normalized = q.trim().toLowerCase();
  const key = cacheKey('search', `${encodeURIComponent(normalized)}:${limit}`);
  const cached = await redis.get(key);

  if (cached) {
    return { ...cached, cached: true };
  }

  const textQuery = { $text: { $search: q.trim() } };
  const textScore = { score: { $meta: 'textScore' } };

  const [launches, news, posts] = await Promise.all([
    Launch.find(textQuery, {
      name: 1,
      slug: 1,
      net: 1,
      status: 1,
      provider: 1,
      imageUrl: 1,
      ...textScore
    })
      .sort(textScore)
      .limit(limit)
      .lean(),
    NewsArticle.find(textQuery, {
      title: 1,
      summary: 1,
      url: 1,
      imageUrl: 1,
      newsSite: 1,
      publishedAt: 1,
      ...textScore
    })
      .sort(textScore)
      .limit(limit)
      .lean(),
    Post.find(
      { ...textQuery, isHidden: false },
      {
        title: 1,
        postType: 1,
        tags: 1,
        upvoteCount: 1,
        commentCount: 1,
        createdAt: 1,
        author: 1,
        ...textScore
      }
    )
      .sort(textScore)
      .limit(limit)
      .populate('author', 'username avatarUrl')
      .lean()
  ]);

  const payload = {
    query: q.trim(),
    launches,
    news,
    posts,
    totalCount: launches.length + news.length + posts.length
  };

  await redis.set(key, payload, { ex: SEARCH_CACHE_TTL_SECONDS });
  return { ...payload, cached: false };
}
