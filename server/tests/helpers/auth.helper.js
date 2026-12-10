import bcrypt from 'bcryptjs';
import { User } from '../../src/models/User.js';
import { signAccessToken, signRefreshToken, generateTokenId } from '../../src/utils/jwt.js';

let userCounter = 0;

export async function createTestUser(overrides = {}) {
  userCounter += 1;
  const suffix = `${Date.now().toString(36)}_${userCounter}`;
  const rawPassword = overrides.password || 'CosmicPass123';
  const passwordHash =
    overrides.passwordHash !== undefined
      ? overrides.passwordHash
      : await bcrypt.hash(rawPassword, 4);

  const doc = await User.create({
    username: overrides.username || `explorer_${suffix}`.slice(0, 30),
    email: overrides.email || `explorer_${suffix}@test.com`,
    passwordHash,
    authProviders: overrides.authProviders || ['local'],
    role: overrides.role || 'user',
    isBanned: overrides.isBanned ?? false,
    avatarUrl: overrides.avatarUrl || '',
    ...(overrides.googleId ? { googleId: overrides.googleId } : {}),
    ...(overrides.passport ? { passport: overrides.passport } : {})
  });

  const accessToken = signAccessToken({
    sub: doc._id.toString(),
    username: doc.username,
    role: doc.role
  });

  return {
    user: doc,
    userId: doc._id.toString(),
    password: rawPassword,
    accessToken,
    authHeader: `Bearer ${accessToken}`
  };
}

export function createAccessTokenForUser(user) {
  return signAccessToken({
    sub: user._id.toString(),
    username: user.username,
    role: user.role
  });
}

export function createRefreshTokenForUser(userId, jti = generateTokenId()) {
  return {
    jti,
    token: signRefreshToken({ sub: userId }, jti)
  };
}

export async function createUserModeratorAdmin() {
  const [standard, moderator, admin] = await Promise.all([
    createTestUser({ role: 'user', username: 'std_explorer', email: 'std@test.com' }),
    createTestUser({ role: 'moderator', username: 'mod_watcher', email: 'mod@test.com' }),
    createTestUser({ role: 'admin', username: 'adm_commander', email: 'adm@test.com' })
  ]);
  return { standard, moderator, admin };
}
