import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { objectIdParamSchema } from '../validators/post.validator.js';
import { hidePostBodySchema } from '../validators/admin.validator.js';
import * as adminController from '../controllers/admin.controller.js';

const router = Router();

router.patch(
  '/posts/:id/hide',
  requireAuth,
  requireRole('moderator', 'admin'),
  validate({ params: objectIdParamSchema, body: hidePostBodySchema }),
  adminController.hidePost
);

export default router;
