import { Router } from 'express';
import { readRateLimiter } from '../middlewares/rateLimit.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { nearbySightingsQuerySchema } from '../validators/post.validator.js';
import * as postController from '../controllers/post.controller.js';

const router = Router();

router.get(
  '/nearby',
  readRateLimiter,
  validate({ query: nearbySightingsQuerySchema }),
  postController.getNearbySightings
);

export default router;
