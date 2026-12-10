import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { readRateLimiter, writeRateLimiter } from '../middlewares/rateLimit.middleware.js';
import * as passportController from '../controllers/passport.controller.js';

const router = Router();

router.get('/me', readRateLimiter, requireAuth, passportController.getMyPassport);
router.post('/check-in', writeRateLimiter, requireAuth, passportController.dailyCheckIn);

export default router;
