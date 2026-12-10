import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { cacheKey, redis } from '../../src/config/redis.js';
import { User } from '../../src/models/User.js';
import { verifyRefreshToken } from '../../src/utils/jwt.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { mockExternal } from '../setup/externalMocks.js';
import { mockLimiters } from '../setup/redisMock.js';
import { createTestUser } from '../helpers/auth.helper.js';

setupMongoMemory();

function extractRefreshCookie(setCookieHeader) {
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader].filter(Boolean);
  return cookies.find((c) => c.startsWith('exospace_refresh_token='));
}

function extractRefreshTokenValue(cookieStr) {
  const match = cookieStr?.match(/exospace_refresh_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

describe('Integration: Authentication & RBAC (/api/v1/auth)', () => {
  it('AUTH-01: registers local user, omits passwordHash, sets HttpOnly refresh cookie', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      username: 'cosmos_pilot',
      email: 'Pilot@Test.com',
      password: 'Password123'
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.message).toBe('string');
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(res.body.data.user.username).toBe('cosmos_pilot');
    expect(res.body.data.user.email).toBe('pilot@test.com');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    const refreshCookie = extractRefreshCookie(res.headers['set-cookie']);
    expect(refreshCookie).toBeTruthy();
    expect(refreshCookie).toMatch(/HttpOnly/i);
    expect(refreshCookie).toMatch(/SameSite=Strict/i);

    const dbUser = await User.findById(res.body.data.user.id).lean();
    expect(dbUser.authProviders).toEqual(['local']);
  });

  it('AUTH-02: rejects duplicate email or username with 409 USER_EXISTS', async () => {
    await createTestUser({ username: 'dup_user', email: 'dup@test.com' });

    const resEmail = await request(app).post('/api/v1/auth/register').send({
      username: 'other_user',
      email: 'dup@test.com',
      password: 'Password123'
    });
    expect(resEmail.status).toBe(409);
    expect(resEmail.body.success).toBe(false);
    expect(resEmail.body.error.code).toBe('USER_EXISTS');

    const resUsername = await request(app).post('/api/v1/auth/register').send({
      username: 'dup_user',
      email: 'unique@test.com',
      password: 'Password123'
    });
    expect(resUsername.status).toBe(409);
    expect(resUsername.body.success).toBe(false);
    expect(resUsername.body.error.code).toBe('USER_EXISTS');
  });

  it('AUTH-03: rejects weak password and invalid username with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      username: 'bad username',
      email: 'not-an-email',
      password: 'weak'
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(3);
  });

  it('AUTH-04: logs in local user and issues accessToken + refresh cookie', async () => {
    await createTestUser({
      username: 'login_user',
      email: 'login@test.com',
      password: 'Password123'
    });

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'login@test.com',
      password: 'Password123'
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(res.body.data.user.email).toBe('login@test.com');
    expect(extractRefreshCookie(res.headers['set-cookie'])).toBeTruthy();
  });

  it('AUTH-05: rejects wrong password or unknown email with 401 INVALID_CREDENTIALS', async () => {
    await createTestUser({ email: 'real@test.com', password: 'Password123' });

    const wrongPass = await request(app).post('/api/v1/auth/login').send({
      email: 'real@test.com',
      password: 'WrongPassword99'
    });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.success).toBe(false);
    expect(wrongPass.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknownEmail = await request(app).post('/api/v1/auth/login').send({
      email: 'missing@test.com',
      password: 'Password123'
    });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('AUTH-06: creates new Google OAuth user on first sign-in', async () => {
    mockExternal.verifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({
        sub: 'google-sub-new-1',
        email: 'newgoogle@test.com',
        email_verified: true,
        name: 'Nova Voyager',
        picture: 'https://example.com/nova.png'
      })
    });

    const res = await request(app).post('/api/v1/auth/google').send({
      idToken: 'valid-google-id-token'
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('newgoogle@test.com');

    const dbUser = await User.findById(res.body.data.user.id).lean();
    expect(dbUser.googleId).toBe('google-sub-new-1');
    expect(dbUser.authProviders).toEqual(['google']);
  });

  it('AUTH-07: links Google account onto existing local user preserving user ID and passport', async () => {
    const { userId } = await createTestUser({
      username: 'linked_local',
      email: 'linked@test.com',
      passport: { xp: 120, apodStreak: 4, sightingsCount: 2, watchPartiesJoined: 1, badges: [] }
    });

    mockExternal.verifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({
        sub: 'google-sub-link-1',
        email: 'linked@test.com',
        email_verified: true,
        name: 'Linked User',
        picture: 'https://example.com/linked.png'
      })
    });

    const res = await request(app).post('/api/v1/auth/google').send({
      idToken: 'valid-google-id-token'
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.id).toBe(userId);
    expect(res.body.data.user.passport.xp).toBe(120);

    const dbUser = await User.findById(userId).lean();
    expect(dbUser.googleId).toBe('google-sub-link-1');
    expect(dbUser.authProviders).toEqual(['local', 'google']);
  });

  it('AUTH-08: returns 503 OAUTH_NOT_CONFIGURED when GOOGLE_CLIENT_ID is empty', async () => {
    env.GOOGLE_CLIENT_ID = '';

    const res = await request(app).post('/api/v1/auth/google').send({
      idToken: 'some-token'
    });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('OAUTH_NOT_CONFIGURED');
  });

  it('AUTH-09 & AUTH-10: rotates refresh token in Redis and rejects replayed old refresh cookie', async () => {
    await createTestUser({ email: 'rotate@test.com', password: 'Password123' });

    const agent = request.agent(app);
    const loginRes = await agent.post('/api/v1/auth/login').send({
      email: 'rotate@test.com',
      password: 'Password123'
    });
    expect(loginRes.status).toBe(200);

    const oldCookie = extractRefreshCookie(loginRes.headers['set-cookie']);
    const oldToken = extractRefreshTokenValue(oldCookie);
    const oldDecoded = verifyRefreshToken(oldToken);
    const oldRedisKey = cacheKey('refresh', `${oldDecoded.sub}:${oldDecoded.jti}`);

    expect(await redis.get(oldRedisKey)).toBe('active');

    // AUTH-09: Rotate via agent
    const refreshRes = await agent.post('/api/v1/auth/refresh');
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(typeof refreshRes.body.data.accessToken).toBe('string');

    const newCookie = extractRefreshCookie(refreshRes.headers['set-cookie']);
    expect(newCookie).toBeTruthy();
    expect(extractRefreshTokenValue(newCookie)).not.toBe(oldToken);
    expect(await redis.get(oldRedisKey)).toBeNull();

    // AUTH-10: Replay old rotated refresh cookie
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie);

    expect(replayRes.status).toBe(401);
    expect(replayRes.body.success).toBe(false);
    expect(replayRes.body.error.code).toBe('REVOKED_REFRESH_TOKEN');
  });

  it('AUTH-11: GET /api/v1/auth/me returns authenticated user & passport', async () => {
    const { authHeader, userId } = await createTestUser({
      passport: { xp: 75, apodStreak: 2, sightingsCount: 1, watchPartiesJoined: 0, badges: [] }
    });

    const res = await request(app).get('/api/v1/auth/me').set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.id).toBe(userId);
    expect(res.body.data.user.passport.xp).toBe(75);
  });

  it('AUTH-12: rejects missing or expired Bearer token on /api/v1/auth/me', async () => {
    const missing = await request(app).get('/api/v1/auth/me');
    expect(missing.status).toBe(401);
    expect(missing.body.success).toBe(false);
    expect(missing.body.error.code).toBe('MISSING_TOKEN');

    const expiredJwt = jwt.sign({ sub: '507f1f77bcf86cd799439011' }, env.JWT_ACCESS_SECRET, {
      expiresIn: -5
    });
    const expired = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredJwt}`);
    expect(expired.status).toBe(401);
    expect(expired.body.success).toBe(false);
    expect(expired.body.error.code).toBe('INVALID_TOKEN');
  });

  it('AUTH-13: rejects banned user with 403 ACCOUNT_BANNED', async () => {
    const { authHeader } = await createTestUser({ isBanned: true });

    const res = await request(app).get('/api/v1/auth/me').set('Authorization', authHeader);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ACCOUNT_BANNED');
  });

  it('AUTH-14: logout revokes refresh key in Redis, clears cookie, and invalidates subsequent /refresh', async () => {
    await createTestUser({ email: 'logout@test.com', password: 'Password123' });

    const agent = request.agent(app);
    const loginRes = await agent.post('/api/v1/auth/login').send({
      email: 'logout@test.com',
      password: 'Password123'
    });
    const cookie = extractRefreshCookie(loginRes.headers['set-cookie']);
    const decoded = verifyRefreshToken(extractRefreshTokenValue(cookie));
    const key = cacheKey('refresh', `${decoded.sub}:${decoded.jti}`);

    const logoutRes = await agent.post('/api/v1/auth/logout');
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);
    expect(await redis.get(key)).toBeNull();

    const clearedCookie = extractRefreshCookie(logoutRes.headers['set-cookie']);
    expect(clearedCookie).toMatch(/exospace_refresh_token=;/);

    const refreshAfterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie);
    expect(refreshAfterLogout.status).toBe(401);
    expect(refreshAfterLogout.body.success).toBe(false);
  });

  it('AUTH-15: returns 429 RATE_LIMIT_EXCEEDED when authRatelimit denies request', async () => {
    mockLimiters.authRatelimit.limit.mockResolvedValueOnce({
      success: false,
      limit: 10,
      remaining: 0,
      reset: Date.now() + 30_000
    });

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'rate@test.com',
      password: 'Password123'
    });

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(res.headers['retry-after']).toBeDefined();
  });
});
