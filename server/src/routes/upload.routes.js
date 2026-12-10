import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { writeRateLimiter } from '../middlewares/rateLimit.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { uploadSignatureSchema } from '../validators/upload.validator.js';
import * as uploadController from '../controllers/upload.controller.js';

const router = Router();

router.post(
  '/signature',
  requireAuth,
  writeRateLimiter,
  validate(uploadSignatureSchema),
  uploadController.createUploadSignature
);

export default router;
