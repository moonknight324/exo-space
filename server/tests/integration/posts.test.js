import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { Launch } from '../../src/models/Launch.js';
import { Post } from '../../src/models/Post.js';
import { User } from '../../src/models/User.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { createTestUser } from '../helpers/auth.helper.js';
import { buildLaunchPayload, buildPostPayload } from '../helpers/fixtures.js';

setupMongoMemory();

describe('Integration: Community Posts & Comments (/api/v1/posts)', () => {
  it('PST-01: creates discussion post, strips XSS, awards +20 XP and FIRST_TRANSMISSION badge', async () => {
    const { authHeader, userId } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', authHeader)
      .send({
        postType: 'discussion',
        title: '<script>alert(1)</script>Starship Flight 7',
        body: '<img src=x onerror="steal()">Hot staging worked cleanly.',
        tags: ['Starship', 'Launch']
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.post.title).toBe('Starship Flight 7');
    expect(res.body.data.post.body).not.toMatch(/onerror=/i);
    expect(res.body.data.passportReward.xpAwarded).toBe(20);
    expect(res.body.data.passportReward.newlyUnlockedBadges).toContain('FIRST_TRANSMISSION');

    const dbUser = await User.findById(userId).lean();
    expect(dbUser.passport.xp).toBe(20);
  });

  it('PST-02: creates polymorphic Launch post and populates targetRef on GET /posts/:id', async () => {
    const { authHeader } = await createTestUser();
    const launch = await Launch.create(buildLaunchPayload());

    const createRes = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', authHeader)
      .send({
        postType: 'discussion',
        title: 'Launch discussion thread',
        body: 'Discussing orbital insertion burn timing for this mission.',
        targetModel: 'Launch',
        targetRef: launch._id.toString()
      });

    expect(createRes.status).toBe(201);
    const postId = createRes.body.data.post._id;

    const getRes = await request(app).get(`/api/v1/posts/${postId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.success).toBe(true);
    expect(getRes.body.data.post.targetModel).toBe('Launch');
    expect(getRes.body.data.post.targetRef.externalId).toBe(launch.externalId);
  });

  it('PST-03: rejects invalid targetRef ObjectId format with 400 VALIDATION_ERROR', async () => {
    const { authHeader } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', authHeader)
      .send({
        postType: 'discussion',
        title: 'Invalid ref post',
        body: 'Attempting to send an unsubstituted template variable.',
        targetModel: 'Launch',
        targetRef: '{{launchId}}'
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.some((d) => d.field === 'targetRef')).toBe(true);
  });

  it('PST-04: creates geo-tagged sky sighting, sets verified + GeoJSON, awards +50 XP & AURORA_HUNTER', async () => {
    const { authHeader, userId } = await createTestUser();

    const res = await request(app)
      .post('/api/v1/posts')
      .set('Authorization', authHeader)
      .send({
        postType: 'sky_sighting',
        title: 'Bright green aurora arc over Tromso',
        body: 'Strong substorm corona visible directly overhead.',
        location: {
          longitude: 18.9553,
          latitude: 69.6492,
          placeName: 'Tromso, Norway'
        },
        kpAtSighting: 5.5
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.post.location.coordinates).toEqual([18.9553, 69.6492]);
    expect(res.body.data.post.isVerifiedSighting).toBe(true);
    expect(res.body.data.passportReward.xpAwarded).toBe(50);
    expect(res.body.data.passportReward.newlyUnlockedBadges).toEqual(
      expect.arrayContaining(['AURORA_HUNTER', 'SKY_WATCHER', 'FIRST_TRANSMISSION'])
    );

    const dbUser = await User.findById(userId).lean();
    expect(dbUser.passport.sightingsCount).toBe(1);
    expect(dbUser.passport.xp).toBe(50);
  });

  it('PST-05: lists posts excluding hidden, placing pinned first, and caching sort=hot in Redis', async () => {
    const { userId } = await createTestUser();

    await Post.create([
      buildPostPayload(userId, { title: 'Regular post', upvoteCount: 10, isPinned: false }),
      buildPostPayload(userId, { title: 'Pinned post', upvoteCount: 1, isPinned: true }),
      buildPostPayload(userId, { title: 'Hidden post', upvoteCount: 99, isHidden: true })
    ]);

    const latestRes = await request(app).get('/api/v1/posts?sort=latest');
    expect(latestRes.status).toBe(200);
    expect(latestRes.body.data.posts).toHaveLength(2);
    expect(latestRes.body.data.posts[0].title).toBe('Pinned post');
    expect(latestRes.body.meta.cached).toBe(false);

    const hotFirst = await request(app).get('/api/v1/posts?sort=hot');
    expect(hotFirst.status).toBe(200);
    expect(hotFirst.body.data.posts[0].title).toBe('Pinned post');
    expect(hotFirst.body.meta.cached).toBe(false);

    const hotSecond = await request(app).get('/api/v1/posts?sort=hot');
    expect(hotSecond.status).toBe(200);
    expect(hotSecond.body.meta.cached).toBe(true);
  });

  it('PST-06: allows author to PATCH own post and blocks non-owner non-staff with 403 FORBIDDEN', async () => {
    const owner = await createTestUser({ username: 'post_owner', email: 'owner@test.com' });
    const other = await createTestUser({ username: 'other_user', email: 'other@test.com' });
    const post = await Post.create(buildPostPayload(owner.userId));

    const forbidden = await request(app)
      .patch(`/api/v1/posts/${post._id}`)
      .set('Authorization', other.authHeader)
      .send({ title: 'Hijacked title' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.success).toBe(false);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const allowed = await request(app)
      .patch(`/api/v1/posts/${post._id}`)
      .set('Authorization', owner.authHeader)
      .send({ title: 'Updated Falcon 9 title' });
    expect(allowed.status).toBe(200);
    expect(allowed.body.success).toBe(true);
    expect(allowed.body.data.post.title).toBe('Updated Falcon 9 title');
  });

  it('PST-07: toggles post upvote atomically on consecutive calls', async () => {
    const { authHeader, userId } = await createTestUser();
    const post = await Post.create(buildPostPayload(userId));

    const upRes = await request(app)
      .post(`/api/v1/posts/${post._id}/upvote`)
      .set('Authorization', authHeader);
    expect(upRes.status).toBe(200);
    expect(upRes.body.data).toMatchObject({ upvoted: true, upvoteCount: 1 });

    const downRes = await request(app)
      .post(`/api/v1/posts/${post._id}/upvote`)
      .set('Authorization', authHeader);
    expect(downRes.status).toBe(200);
    expect(downRes.body.data).toMatchObject({ upvoted: false, upvoteCount: 0 });
  });

  it('PST-08: creates top-level comment and nested reply, increments commentCount, returns nested tree', async () => {
    const { authHeader, userId } = await createTestUser();
    const post = await Post.create(buildPostPayload(userId));

    const topRes = await request(app)
      .post(`/api/v1/posts/${post._id}/comments`)
      .set('Authorization', authHeader)
      .send({ body: 'Top-level observation' });
    expect(topRes.status).toBe(201);
    const parentId = topRes.body.data.comment._id;

    const replyRes = await request(app)
      .post(`/api/v1/posts/${post._id}/comments`)
      .set('Authorization', authHeader)
      .send({ body: 'Nested reply observation', parentCommentId: parentId });
    expect(replyRes.status).toBe(201);

    const updatedPost = await Post.findById(post._id).lean();
    expect(updatedPost.commentCount).toBe(2);

    const listRes = await request(app).get(`/api/v1/posts/${post._id}/comments`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.comments).toHaveLength(1);
    expect(listRes.body.data.comments[0].replies).toHaveLength(1);
    expect(listRes.body.data.comments[0].replies[0].body).toBe('Nested reply observation');
  });

  it('PST-09: deletes post by author or admin and subsequent GET returns 404', async () => {
    const author = await createTestUser({ username: 'del_author', email: 'del@test.com' });
    const post = await Post.create(buildPostPayload(author.userId));

    const delRes = await request(app)
      .delete(`/api/v1/posts/${post._id}`)
      .set('Authorization', author.authHeader);
    expect(delRes.status).toBe(200);
    expect(delRes.body.success).toBe(true);

    const getRes = await request(app).get(`/api/v1/posts/${post._id}`);
    expect(getRes.status).toBe(404);
    expect(getRes.body.error.code).toBe('POST_NOT_FOUND');
  });
});
