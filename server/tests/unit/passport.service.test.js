import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { createTestUser } from '../helpers/auth.helper.js';
import {
  XP_REWARDS,
  awardPassportReward,
  getPassportProfile,
  recordDailyCheckIn
} from '../../src/services/passport.service.js';

setupMongoMemory();

describe('services/passport.service.js', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('awards XP, increments sightingsCount, and unlocks milestone badges without duplicates', async () => {
    const { userId } = await createTestUser();

    const first = await awardPassportReward(userId, {
      xpDelta: XP_REWARDS.VERIFIED_SIGHTING,
      sightingDelta: 1,
      extraBadgeCodes: ['AURORA_HUNTER']
    });

    expect(first.xpAwarded).toBe(50);
    expect(first.passport.xp).toBe(50);
    expect(first.passport.sightingsCount).toBe(1);
    expect(first.newlyUnlockedBadges).toEqual(
      expect.arrayContaining(['AURORA_HUNTER', 'FIRST_TRANSMISSION', 'SKY_WATCHER'])
    );

    const second = await awardPassportReward(userId, {
      xpDelta: XP_REWARDS.POST_CREATED,
      extraBadgeCodes: ['AURORA_HUNTER']
    });

    expect(second.passport.xp).toBe(70);
    expect(second.newlyUnlockedBadges).toEqual([]);
  });

  it('handles UTC daily check-in idempotency, consecutive streak increment, and >48h reset', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'));

    const { userId } = await createTestUser();

    // Day 1 check-in
    const day1 = await recordDailyCheckIn(userId);
    expect(day1.alreadyCheckedIn).toBe(false);
    expect(day1.xpAwarded).toBe(XP_REWARDS.DAILY_CHECK_IN);
    expect(day1.passport.apodStreak).toBe(1);
    expect(day1.passport.xp).toBe(15);

    // Same UTC day repeat (even 12 hours later on same UTC day)
    vi.setSystemTime(new Date('2026-12-01T22:30:00.000Z'));
    const repeat = await recordDailyCheckIn(userId);
    expect(repeat.alreadyCheckedIn).toBe(true);
    expect(repeat.xpAwarded).toBe(0);
    expect(repeat.passport.apodStreak).toBe(1);
    expect(repeat.passport.xp).toBe(15);

    // Day 2 consecutive UTC day -> streak increments to 2
    vi.setSystemTime(new Date('2026-12-02T01:00:00.000Z'));
    const day2 = await recordDailyCheckIn(userId);
    expect(day2.alreadyCheckedIn).toBe(false);
    expect(day2.xpAwarded).toBe(15);
    expect(day2.passport.apodStreak).toBe(2);
    expect(day2.passport.xp).toBe(30);
    expect(day2.newlyUnlockedBadges).toContain('FIRST_TRANSMISSION');

    // Day 3 consecutive UTC day -> unlocks COSMIC_STREAK_3
    vi.setSystemTime(new Date('2026-12-03T08:00:00.000Z'));
    const day3 = await recordDailyCheckIn(userId);
    expect(day3.passport.apodStreak).toBe(3);
    expect(day3.newlyUnlockedBadges).toContain('COSMIC_STREAK_3');

    // Day 6 (missed Days 4 and 5) -> resets streak back to 1
    vi.setSystemTime(new Date('2026-12-06T08:00:00.000Z'));
    const day6 = await recordDailyCheckIn(userId);
    expect(day6.alreadyCheckedIn).toBe(false);
    expect(day6.passport.apodStreak).toBe(1);
  });

  it('fetches passport profile and throws 404 for unknown user', async () => {
    const { userId, user } = await createTestUser();
    const profile = await getPassportProfile(userId);

    expect(profile.username).toBe(user.username);
    expect(profile.passport.xp).toBe(0);

    await expect(getPassportProfile('507f1f77bcf86cd799439011')).rejects.toMatchObject({
      statusCode: 404,
      code: 'USER_NOT_FOUND'
    });
  });
});
