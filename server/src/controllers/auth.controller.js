import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { REFRESH_TOKEN_TTL_SECONDS } from '../utils/jwt.js';
import * as authService from '../services/auth.service.js';

export const REFRESH_COOKIE_NAME = 'exospace_refresh_token';

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'strict',
  path: '/api/v1/auth',
  maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000
};

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, REFRESH_COOKIE_OPTIONS);
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'strict',
    path: '/api/v1/auth'
  });
}

export const register = asyncHandler(async (req, res) => {
  const { accessToken, refreshToken, user } = await authService.registerUser(req.body);
  setRefreshCookie(res, refreshToken);

  return res.status(201).json(
    new ApiResponse('Account registered successfully', { accessToken, user })
  );
});

export const login = asyncHandler(async (req, res) => {
  const { accessToken, refreshToken, user } = await authService.loginUser(req.body);
  setRefreshCookie(res, refreshToken);

  return res.status(200).json(
    new ApiResponse('Logged in successfully', { accessToken, user })
  );
});

export const googleAuth = asyncHandler(async (req, res) => {
  const { accessToken, refreshToken, user } = await authService.authenticateWithGoogle(
    req.body.idToken
  );
  setRefreshCookie(res, refreshToken);

  return res.status(200).json(
    new ApiResponse('Google authentication successful', { accessToken, user })
  );
});

export const refresh = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.[REFRESH_COOKIE_NAME];
  const { accessToken, refreshToken, user } = await authService.refreshAuthSession(incomingToken);
  setRefreshCookie(res, refreshToken);

  return res.status(200).json(
    new ApiResponse('Session refreshed successfully', { accessToken, user })
  );
});

export const logout = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await authService.logoutUser(incomingToken);
  clearRefreshCookie(res);

  return res.status(200).json(new ApiResponse('Logged out successfully', null));
});

export const me = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw ApiError.unauthorized('Authentication required');
  }

  const user = await authService.getCurrentUser(req.user.id);
  return res.status(200).json(new ApiResponse('User profile fetched successfully', { user }));
});
