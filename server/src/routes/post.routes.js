import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { readRateLimiter, writeRateLimiter } from '../middlewares/rateLimit.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  objectIdParamSchema,
  createPostSchema,
  updatePostSchema,
  listPostsQuerySchema,
  createCommentSchema,
  listCommentsQuerySchema,
  nearbySightingsQuerySchema
} from '../validators/post.validator.js';
import * as postController from '../controllers/post.controller.js';

const router = Router();

router.get(
  '/sightings/nearby',
  readRateLimiter,
  validate({ query: nearbySightingsQuerySchema }),
  postController.getNearbySightings
);

router.get(
  '/',
  readRateLimiter,
  validate({ query: listPostsQuerySchema }),
  postController.listPosts
);

router.get(
  '/:id',
  readRateLimiter,
  validate({ params: objectIdParamSchema }),
  postController.getPost
);

router.post(
  '/',
  requireAuth,
  writeRateLimiter,
  validate(createPostSchema),
  postController.createPost
);

router.patch(
  '/:id',
  requireAuth,
  writeRateLimiter,
  validate({ params: objectIdParamSchema, body: updatePostSchema }),
  postController.updatePost
);

router.delete(
  '/:id',
  requireAuth,
  writeRateLimiter,
  validate({ params: objectIdParamSchema }),
  postController.deletePost
);

router.post(
  '/:id/upvote',
  requireAuth,
  writeRateLimiter,
  validate({ params: objectIdParamSchema }),
  postController.toggleUpvote
);

router.get(
  '/:id/comments',
  readRateLimiter,
  validate({ params: objectIdParamSchema, query: listCommentsQuerySchema }),
  postController.listComments
);

router.post(
  '/:id/comments',
  requireAuth,
  writeRateLimiter,
  validate({ params: objectIdParamSchema, body: createCommentSchema }),
  postController.createComment
);

export default router;
