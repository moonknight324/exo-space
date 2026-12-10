import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import {
  ACCESS_TOKEN_EXPIRY,
  REFRESH_TOKEN_EXPIRY,
  REFRESH_TOKEN_TTL_SECONDS,
  generateTokenId,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken
} from '../../src/utils/jwt.js';

describe('utils/jwt.js', () => {
  it('exports expected expiry constants and generates unique UUID token IDs', () => {
    expect(ACCESS_TOKEN_EXPIRY).toBe('15m');
    expect(REFRESH_TOKEN_EXPIRY).toBe('7d');
    expect(REFRESH_TOKEN_TTL_SECONDS).toBe(7 * 24 * 60 * 60);

    const id1 = generateTokenId();
    const id2 = generateTokenId();
    expect(id1).toMatch(/^[0-9a-f-]{36}$/i);
    expect(id2).toMatch(/^[0-9a-f-]{36}$/i);
    expect(id1).not.toBe(id2);
  });

  it('signs and verifies access tokens with the access secret', () => {
    const token = signAccessToken({ sub: 'user-123', username: 'orion', role: 'user' });
    const decoded = verifyAccessToken(token);

    expect(decoded.sub).toBe('user-123');
    expect(decoded.username).toBe('orion');
    expect(decoded.role).toBe('user');
    expect(decoded.exp).toBeGreaterThan(decoded.iat);
  });

  it('signs and verifies refresh tokens with jti claim using refresh secret', () => {
    const jti = generateTokenId();
    const token = signRefreshToken({ sub: 'user-123' }, jti);
    const decoded = verifyRefreshToken(token);

    expect(decoded.sub).toBe('user-123');
    expect(decoded.jti).toBe(jti);
    expect(() => verifyAccessToken(token)).toThrow();
  });

  it('rejects expired or tampered tokens', () => {
    const expiredToken = jwt.sign({ sub: 'user-123' }, env.JWT_ACCESS_SECRET, { expiresIn: -10 });
    expect(() => verifyAccessToken(expiredToken)).toThrow(/expired/i);

    const tampered = `${signAccessToken({ sub: 'user-123' })}tampered`;
    expect(() => verifyAccessToken(tampered)).toThrow();
  });
});
