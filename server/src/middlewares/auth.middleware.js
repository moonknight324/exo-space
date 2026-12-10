import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessToken } from '../utils/jwt.js';

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.slice(7).trim() || null;
}

async function loadActiveUser(userId) {
  const user = await User.findById(userId)
    .select('username email role isBanned')
    .lean();

  if (!user) {
    throw ApiError.unauthorized('User account no longer exists', 'USER_NOT_FOUND');
  }

  if (user.isBanned) {
    throw ApiError.forbidden('Account has been suspended', 'ACCOUNT_BANNED');
  }

  return {
    id: user._id.toString(),
    username: user.username,
    email: user.email,
    role: user.role
  };
}

/**
 * Verifies the Bearer JWT access token, checks user existence and ban status,
 * and attaches `req.user` = { id, username, email, role }.
 */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    throw ApiError.unauthorized('Missing or invalid Authorization header', 'MISSING_TOKEN');
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    const message =
      err?.name === 'TokenExpiredError' ? 'Access token has expired' : 'Invalid access token';
    throw ApiError.unauthorized(message, 'INVALID_TOKEN');
  }

  req.user = await loadActiveUser(decoded.sub);
  next();
});

/**
 * Attaches `req.user` if a valid Bearer token is present, without failing on anonymous requests.
 */
export const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    return next();
  }

  try {
    const decoded = verifyAccessToken(token);
    req.user = await loadActiveUser(decoded.sub);
  } catch {
    // Ignore invalid/expired/banned tokens on optional auth routes
  }

  return next();
});
