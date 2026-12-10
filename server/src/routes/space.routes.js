import { Router } from 'express';
import { readRateLimiter } from '../middlewares/rateLimit.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { launchesQuerySchema, apodQuerySchema } from '../validators/space.validator.js';
import * as spaceController from '../controllers/space.controller.js';

const router = Router();

router.get(
  '/launches',
  readRateLimiter,
  validate({ query: launchesQuerySchema }),
  spaceController.getLaunches
);
router.get(
  '/apod',
  readRateLimiter,
  validate({ query: apodQuerySchema }),
  spaceController.getApod
);
router.get('/weather', readRateLimiter, spaceController.getWeather);
router.get('/iss', readRateLimiter, spaceController.getIssPosition);

export default router;
