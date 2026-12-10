import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { Post } from '../../src/models/Post.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { createUserModeratorAdmin } from '../helpers/auth.helper.js';
import { buildPostPayload } from '../helpers/fixtures.js';

setupMongoMemory();

describe('Integration: Moderation (/api/v1/moderation)', () => {
  it('MOD-01: allows moderator to hide and restore a post and excludes hidden posts from feed', async () => {
    const { standard, moderator } = await createUserModeratorAdmin();
    const post = await Post.create(buildPostPayload(standard.userId, { title: 'Spammy post' }));

    const hideRes = await request(app)
      .patch(`/api/v1/moderation/posts/${post._id}/hide`)
      .set('Authorization', moderator.authHeader)
      .send({ isHidden: true, reason: 'Spam' });

    expect(hideRes.status).toBe(200);
    expect(hideRes.body.success).toBe(true);
    expect(hideRes.body.data.post).toMatchObject({
      isHidden: true,
      moderatedBy: moderator.userId,
      moderationReason: 'Spam'
    });

    const listWhileHidden = await request(app).get('/api/v1/posts');
    expect(listWhileHidden.body.data.posts).toHaveLength(0);

    const restoreRes = await request(app)
      .patch(`/api/v1/moderation/posts/${post._id}/hide`)
      .set('Authorization', moderator.authHeader)
      .send({ isHidden: false });

    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.post.isHidden).toBe(false);

    const listRestored = await request(app).get('/api/v1/posts');
    expect(listRestored.body.data.posts).toHaveLength(1);
  });

  it('MOD-02: blocks standard user from moderation endpoints with 403 FORBIDDEN', async () => {
    const { standard } = await createUserModeratorAdmin();
    const post = await Post.create(buildPostPayload(standard.userId));

    const res = await request(app)
      .patch(`/api/v1/moderation/posts/${post._id}/hide`)
      .set('Authorization', standard.authHeader)
      .send({ isHidden: true, reason: 'Unauthorized attempt' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
