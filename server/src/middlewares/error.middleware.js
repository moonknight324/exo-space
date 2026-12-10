import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Centralized Express error handler returning the standardized error envelope.
 */
export function errorHandler(err, _req, res, _next) {
  let statusCode = err instanceof ApiError ? err.statusCode : 500;
  let code = err instanceof ApiError ? err.code : 'INTERNAL_ERROR';
  let message = err instanceof ApiError ? err.message : 'An unexpected error occurred';
  let details = err instanceof ApiError ? err.details : [];

  if (err?.name === 'ValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Database validation failed';
    details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message
    }));
  } else if (err?.code === 11000) {
    statusCode = 409;
    code = 'CONFLICT';
    const duplicateFields = Object.keys(err.keyPattern || {});
    message = duplicateFields.length
      ? `${duplicateFields.join(', ')} already exists`
      : 'Duplicate resource conflict';
  } else if (err?.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid ${err.path || 'identifier'}`;
  } else if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON request body';
  } else if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'INVALID_TOKEN';
    message = err.name === 'TokenExpiredError' ? 'Token has expired' : 'Invalid authentication token';
  }

  if (statusCode >= 500) {
    console.error('[ERROR]', err?.stack || err);
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message: !env.isProd || statusCode < 500 ? message : 'Internal server error',
      details
    }
  });
}
