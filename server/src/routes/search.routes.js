import { Router } from 'express';
import { readRateLimiter } from '../middlewares/rateLimit.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { searchQuerySchema } from '../validators/search.validator.js';
import * as searchController from '../controllers/search.controller.js';

const router = Router();

router.get('/', readRateLimiter, validate({ query: searchQuerySchema }), searchController.search);

export default router;
