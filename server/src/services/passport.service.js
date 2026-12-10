import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

export const XP_REWARDS = Object.freeze({
  POST_CREATED: 20,
  VERIFIED_SIGHTING: 50,
  COMMENT_CREATED: 10,
  DAILY_CHECK_IN: 15
});

function utcDayString(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function resolveMilestoneBadges(passport, extraCodes = []) {
  const existing = new Set((passport.badges || []).map((b) => b.code));
  const candidates = new Set(extraCodes);

  if (passport.xp >= 20) candidates.add('FIRST_TRANSMISSION');
  if (passport.xp >= 500) candidates.add('ORBITAL_VETERAN');
  if (passport.sightingsCount >= 1) candidates.add('SKY_WATCHER');
  if (passport.sightingsCount >= 5) candidates.add('FIVE_SIGHTINGS');
  if (passport.apodStreak >= 3) candidates.add('COSMIC_STREAK_3');
  if (passport.apodStreak >= 7) candidates.add('COSMIC_STREAK_7');

  const newlyUnlocked = [];
  for (const code of candidates) {
    if (!existing.has(code)) {
      newlyUnlocked.push({ code, unlockedAt: new Date() });
    }
  }
  return newlyUnlocked;
}

/**
 * Atomically awards Space Passport XP / sighting counters and unlocks milestone badges.
 */
export async function awardPassportReward(
  userId,
  { xpDelta = 0, sightingDelta = 0, extraBadgeCodes = [] } = {}
) {
  const user = await User.findByIdAndUpdate(
    userId,
    {
      $inc: {
        'passport.xp': xpDelta,
        'passport.sightingsCount': sightingDelta
      }
    },
    { returnDocument: 'after' }
  ).select('passport');

  if (!user) {
    throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  }

  const newlyUnlocked = resolveMilestoneBadges(user.passport, extraBadgeCodes);
  if (newlyUnlocked.length > 0) {
    user.passport.badges.push(...newlyUnlocked);
    await user.save();
  }

  return {
    xpAwarded: xpDelta,
    newlyUnlockedBadges: newlyUnlocked.map((b) => b.code),
    passport: user.passport
  };
}

/**
 * Records a user's daily cosmic/APOD check-in, updating streak and awarding XP/badges.
 */
export async function recordDailyCheckIn(userId) {
  const user = await User.findById(userId).select('passport');
  if (!user) {
    throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  }

  const now = new Date();
  const todayStr = utcDayString(now);
  const lastStr = user.passport.lastApodCheckIn ? utcDayString(user.passport.lastApodCheckIn) : null;

  if (lastStr === todayStr) {
    return {
      alreadyCheckedIn: true,
      xpAwarded: 0,
      newlyUnlockedBadges: [],
      passport: user.passport
    };
  }

  const yesterdayStr = utcDayString(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  const nextStreak = lastStr === yesterdayStr ? (user.passport.apodStreak || 0) + 1 : 1;

  user.passport.apodStreak = nextStreak;
  user.passport.lastApodCheckIn = now;
  user.passport.xp = (user.passport.xp || 0) + XP_REWARDS.DAILY_CHECK_IN;

  const newlyUnlocked = resolveMilestoneBadges(user.passport);
  if (newlyUnlocked.length > 0) {
    user.passport.badges.push(...newlyUnlocked);
  }

  await user.save();

  return {
    alreadyCheckedIn: false,
    xpAwarded: XP_REWARDS.DAILY_CHECK_IN,
    newlyUnlockedBadges: newlyUnlocked.map((b) => b.code),
    passport: user.passport
  };
}

/**
 * Fetches the authenticated user's Space Passport profile.
 */
export async function getPassportProfile(userId) {
  const user = await User.findById(userId).select('username avatarUrl passport').lean();
  if (!user) {
    throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  }

  return {
    username: user.username,
    avatarUrl: user.avatarUrl || '',
    passport: user.passport
  };
}
