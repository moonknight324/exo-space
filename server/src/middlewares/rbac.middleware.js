import { ApiError } from '../utils/ApiError.js';

/**
 * Role-Based Access Control (RBAC) middleware.
 * Accepts either spread roles (`requireRole('admin', 'moderator')`)
 * or an array (`requireRole(['admin', 'moderator'])`).
 */
export function requireRole(...allowedRoles) {
  const roles = allowedRoles.flat();

  return (req, _res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required', 'UNAUTHORIZED'));
    }

    if (!roles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          'You do not have permission to perform this action',
          'FORBIDDEN'
        )
      );
    }

    return next();
  };
}
