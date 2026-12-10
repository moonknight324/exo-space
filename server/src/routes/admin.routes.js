import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { objectIdParamSchema } from '../validators/post.validator.js';
import {
  syncSourceParamsSchema,
  banUserBodySchema,
  syncLogsQuerySchema
} from '../validators/admin.validator.js';
import * as adminController from '../controllers/admin.controller.js';

const router = Router();

router.post(
  '/sync/:source',
  requireAuth,
  requireRole('admin'),
  validate({ params: syncSourceParamsSchema }),
  adminController.triggerSync
);

router.patch(
  '/users/:id/ban',
  requireAuth,
  requireRole('moderator', 'admin'),
  validate({ params: objectIdParamSchema, body: banUserBodySchema }),
  adminController.banUser
);

router.get(
  '/sync-logs',
  requireAuth,
  requireRole('moderator', 'admin'),
  validate({ query: syncLogsQuerySchema }),
  adminController.listSyncLogs
);

export default router;
