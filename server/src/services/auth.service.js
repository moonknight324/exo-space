import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { redis, cacheKey } from '../config/redis.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import {
  generateTokenId,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  REFRESH_TOKEN_TTL_SECONDS
} from '../utils/jwt.js';

const BCRYPT_SALT_ROUNDS = 12;
const googleClient = env.GOOGLE_CLIENT_ID ? new OAuth2Client(env.GOOGLE_CLIENT_ID) : null;

function formatAuthUser(user) {
  return {
    id: user._id.toString(),
    username: user.username,
    email: user.email,
    avatarUrl: user.avatarUrl || '',
    role: user.role,
    passport: user.passport
  };
}

function refreshKey(userId, jti) {
  return cacheKey('refresh', `${userId}:${jti}`);
}

async function issueAuthSession(user) {
  const userId = user._id.toString();
  const jti = generateTokenId();

  const accessToken = signAccessToken({
    sub: userId,
    username: user.username,
    role: user.role
  });

  const refreshToken = signRefreshToken({ sub: userId }, jti);

  await redis.set(refreshKey(userId, jti), 'active', {
    ex: REFRESH_TOKEN_TTL_SECONDS
  });

  return {
    accessToken,
    refreshToken,
    user: formatAuthUser(user)
  };
}

async function generateUniqueUsername(baseInput) {
  const sanitized = (baseInput || 'explorer')
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 22);

  const base = sanitized.length >= 3 ? sanitized : 'explorer';
  const existing = await User.findOne({ username: base }).select('_id').lean();
  if (!existing) return base;

  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${base}_${suffix}`.slice(0, 30);
}

/**
 * Registers a new local user and issues access + refresh tokens.
 */
export async function registerUser({ username, email, password }) {
  const normalizedEmail = email.toLowerCase();

  const existing = await User.findOne({
    $or: [{ email: normalizedEmail }, { username }]
  })
    .select('email username')
    .lean();

  if (existing) {
    const field = existing.email === normalizedEmail ? 'Email' : 'Username';
    throw ApiError.conflict(`${field} is already in use`, 'USER_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  const user = await User.create({
    username,
    email: normalizedEmail,
    passwordHash,
    authProviders: ['local']
  });

  return issueAuthSession(user);
}

/**
 * Authenticates a user with email and password.
 */
export async function loginUser({ email, password }) {
  const normalizedEmail = email.toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

  if (!user || !user.passwordHash) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (user.isBanned) {
    throw ApiError.forbidden('Account has been suspended', 'ACCOUNT_BANNED');
  }

  return issueAuthSession(user);
}

/**
 * Verifies a Google ID token and performs unified account linking.
 */
export async function authenticateWithGoogle(idToken) {
  if (!googleClient || !env.GOOGLE_CLIENT_ID) {
    throw new ApiError(503, 'Google OAuth is not configured on the server', 'OAUTH_NOT_CONFIGURED');
  }

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: env.GOOGLE_CLIENT_ID
    });
    payload = ticket.getPayload();
  } catch {
    throw ApiError.unauthorized('Invalid Google ID token', 'INVALID_GOOGLE_TOKEN');
  }

  if (!payload?.sub || !payload?.email || !payload?.email_verified) {
    throw ApiError.unauthorized('Google account email is not verified', 'UNVERIFIED_GOOGLE_EMAIL');
  }

  const googleId = payload.sub;
  const normalizedEmail = payload.email.toLowerCase();

  let user = await User.findOne({ googleId });

  if (!user) {
    user = await User.findOne({ email: normalizedEmail });
    if (user) {
      user.googleId = googleId;
      if (!user.authProviders.includes('google')) {
        user.authProviders.push('google');
      }
      if (!user.avatarUrl && payload.picture) {
        user.avatarUrl = payload.picture;
      }
      await user.save();
    } else {
      const username = await generateUniqueUsername(payload.name || normalizedEmail.split('@')[0]);
      user = await User.create({
        username,
        email: normalizedEmail,
        googleId,
        authProviders: ['google'],
        avatarUrl: payload.picture || ''
      });
    }
  }

  if (user.isBanned) {
    throw ApiError.forbidden('Account has been suspended', 'ACCOUNT_BANNED');
  }

  return issueAuthSession(user);
}

/**
 * Rotates a Redis-backed refresh token and issues a fresh access/refresh pair.
 */
export async function refreshAuthSession(refreshToken) {
  if (!refreshToken) {
    throw ApiError.unauthorized('Refresh token missing', 'MISSING_REFRESH_TOKEN');
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch {
    throw ApiError.unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
  }

  const key = refreshKey(decoded.sub, decoded.jti);
  const exists = await redis.get(key);
  if (!exists) {
    throw ApiError.unauthorized('Refresh token has been revoked', 'REVOKED_REFRESH_TOKEN');
  }

  await redis.del(key);

  const user = await User.findById(decoded.sub).lean();
  if (!user) {
    throw ApiError.unauthorized('User no longer exists', 'USER_NOT_FOUND');
  }
  if (user.isBanned) {
    throw ApiError.forbidden('Account has been suspended', 'ACCOUNT_BANNED');
  }

  return issueAuthSession(user);
}

/**
 * Revokes the current refresh token in Redis on logout.
 */
export async function logoutUser(refreshToken) {
  if (!refreshToken) return;

  try {
    const decoded = verifyRefreshToken(refreshToken);
    if (decoded?.sub && decoded?.jti) {
      await redis.del(refreshKey(decoded.sub, decoded.jti));
    }
  } catch {
    // Ignore expired or invalid tokens so logout remains idempotent
  }
}

/**
 * Returns the authenticated user's profile.
 */
export async function getCurrentUser(userId) {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw ApiError.notFound('User not found', 'USER_NOT_FOUND');
  }
  return formatAuthUser(user);
}
