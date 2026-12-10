import { z } from 'zod';
import { POST_TYPES, TARGET_MODELS } from '../models/Post.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const objectIdParamSchema = z.object({
  id: z.string().regex(objectIdRegex, 'Invalid identifier format')
});

const locationSchema = z.object({
  longitude: z.coerce.number().min(-180).max(180),
  latitude: z.coerce.number().min(-90).max(90),
  placeName: z.string().trim().min(1).max(140).optional()
});

export const createPostSchema = z
  .object({
    postType: z.enum(POST_TYPES),
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(180),
    body: z.string().trim().min(5, 'Body must be at least 5 characters').max(5000),
    tags: z.array(z.string().trim().min(1).max(40)).max(5).optional(),
    mediaUrls: z.array(z.string().url()).max(4).optional(),
    targetModel: z.enum(TARGET_MODELS).optional(),
    targetRef: z.string().regex(objectIdRegex, 'Invalid targetRef ObjectId').optional(),
    location: locationSchema.optional(),
    kpAtSighting: z.coerce.number().min(0).max(9).optional()
  })
  .refine(
    (data) => Boolean(data.targetModel) === Boolean(data.targetRef),
    {
      message: 'targetModel and targetRef must be provided together',
      path: ['targetRef']
    }
  );

export const updatePostSchema = z
  .object({
    title: z.string().trim().min(3).max(180).optional(),
    body: z.string().trim().min(5).max(5000).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(5).optional(),
    mediaUrls: z.array(z.string().url()).max(4).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update'
  });

export const listPostsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  postType: z.enum(POST_TYPES).optional(),
  tag: z.string().trim().min(1).max(40).optional(),
  targetModel: z.enum(TARGET_MODELS).optional(),
  targetRef: z.string().regex(objectIdRegex, 'Invalid targetRef ObjectId').optional(),
  sort: z.enum(['latest', 'hot']).default('latest')
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  parentCommentId: z
    .string()
    .regex(objectIdRegex, 'Invalid parentCommentId format')
    .nullable()
    .optional()
});

export const listCommentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});

export const nearbySightingsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(1).max(2000).default(250),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});
