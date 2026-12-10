import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { createAccessTokenForUser, createTestUser } from '../helpers/auth.helper.js';

setupMongoMemory();

describe('Integration: Space Passport (/api/v1/passport)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('PAS-01: GET /api/v1/passport/me returns passport stats and badges', async () => {
    const { authHeader, user } = await createTestUser({
      passport: {
        xp: 110,
        apodStreak: 3,
        sightingsCount: 2,
        watchPartiesJoined: 1,
        badges: [{ code: 'COSMIC_STREAK_3', unlockedAt: new Date() }]
      }
    });

    const res = await request(app).get('/api/v1/passport/me').set('Authorization', authHeader);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.username).toBe(user.username);
    expect(res.body.data.passport).toMatchObject({
      xp: 110,
      apodStreak: 3,
      sightingsCount: 2,
      watchPartiesJoined: 1
    });
    expect(res.body.data.passport.badges).toHaveLength(1);
  });

  it('PAS-02: POST /api/v1/passport/check-in enforces daily idempotency, streak increment, and gap reset', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'));

    const { authHeader, user } = await createTestUser();

    // Day 1
    const day1 = await request(app)
      .post('/api/v1/passport/check-in')
      .set('Authorization', authHeader);
    expect(day1.status).toBe(200);
    expect(day1.body.success).toBe(true);
    expect(day1.body.data.alreadyCheckedIn).toBe(false);
    expect(day1.body.data.xpAwarded).toBe(15);
    expect(day1.body.data.passport.apodStreak).toBe(1);

    // Same-day repeat
    const repeat = await request(app)
      .post('/api/v1/passport/check-in')
      .set('Authorization', authHeader);
    expect(repeat.status).toBe(200);
    expect(repeat.body.data.alreadyCheckedIn).toBe(true);
    expect(repeat.body.data.xpAwarded).toBe(0);
    expect(repeat.body.data.passport.apodStreak).toBe(1);

    // Day 2 (issue fresh 15m access token for new system time)
    vi.setSystemTime(new Date('2026-12-02T12:00:00.000Z'));
    const day2Token = `Bearer ${createAccessTokenForUser(user)}`;
    const day2 = await request(app)
      .post('/api/v1/passport/check-in')
      .set('Authorization', day2Token);
    expect(day2.status).toBe(200);
    expect(day2.body.data.alreadyCheckedIn).toBe(false);
    expect(day2.body.data.passport.apodStreak).toBe(2);

    // Day 5 (missed gap) -> resets streak to 1
    vi.setSystemTime(new Date('2026-12-05T12:00:00.000Z'));
    const day5Token = `Bearer ${createAccessTokenForUser(user)}`;
    const day5 = await request(app)
      .post('/api/v1/passport/check-in')
      .set('Authorization', day5Token);
    expect(day5.status).toBe(200);
    expect(day5.body.data.alreadyCheckedIn).toBe(false);
    expect(day5.body.data.passport.apodStreak).toBe(1);
  });
});
