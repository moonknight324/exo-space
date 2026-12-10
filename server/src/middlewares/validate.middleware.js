import { ApiError } from '../utils/ApiError.js';

/**
 * Validates request body (when passed a Zod schema directly) or
 * { body, query, params } schemas against the incoming request.
 */
export function validate(schemaOrMap) {
  return (req, _res, next) => {
    const isDirectSchema = typeof schemaOrMap?.safeParse === 'function';
    const targets = isDirectSchema ? { body: schemaOrMap } : schemaOrMap;
    const details = [];

    for (const [key, schema] of Object.entries(targets)) {
      if (!schema) continue;

      const result = schema.safeParse(req[key]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: key,
            field: issue.path.join('.'),
            message: issue.message
          });
        }
      } else if (key === 'query') {
        Object.defineProperty(req, 'query', {
          value: result.data,
          writable: true,
          configurable: true,
          enumerable: true
        });
      } else {
        req[key] = result.data;
      }
    }

    if (details.length > 0) {
      return next(ApiError.badRequest('Validation failed', details, 'VALIDATION_ERROR'));
    }

    return next();
  };
}
