import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { Launch } from '../../src/models/Launch.js';
import { NewsArticle } from '../../src/models/NewsArticle.js';
import { Post } from '../../src/models/Post.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { createTestUser } from '../helpers/auth.helper.js';
import {
  buildLaunchPayload,
  buildNewsArticlePayload,
  buildPostPayload
} from '../helpers/fixtures.js';

setupMongoMemory();

describe('Integration: Unified Search (/api/v1/search)', () => {
  it('SRC-01: searches across Launch, NewsArticle, and Post and caches in Redis', async () => {
    const { userId } = await createTestUser();

    await Promise.all([
      Launch.create(buildLaunchPayload({ name: 'Falcon 9 Transporter-12' })),
      NewsArticle.create(buildNewsArticlePayload({ title: 'Falcon booster sets reuse milestone' })),
      Post.create(buildPostPayload(userId, { title: 'Watching Falcon launch live' })),
      Post.create(buildPostPayload(userId, { title: 'Hidden Falcon report', isHidden: true }))
    ]);

    const first = await request(app).get('/api/v1/search?q=Falcon');
    expect(first.status).toBe(200);
    expect(first.body.success).toBe(true);
    expect(first.body.data.launches).toHaveLength(1);
    expect(first.body.data.news).toHaveLength(1);
    expect(first.body.data.posts).toHaveLength(1);
    expect(first.body.meta).toMatchObject({ totalCount: 3, cached: false });

    const second = await request(app).get('/api/v1/search?q=Falcon');
    expect(second.status).toBe(200);
    expect(second.body.meta.cached).toBe(true);
  });

  it('SRC-02: rejects search queries shorter than 2 characters with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).get('/api/v1/search?q=a');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
