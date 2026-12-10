import { z } from 'zod';

export const syncSourceParamsSchema = z.object({
  source: z.enum([
    'launches',
    'apod',
    'weather',
    'sync_launches',
    'sync_apod',
    'sync_weather'
  ])
});

export const hidePostBodySchema = z
  .object({
    isHidden: z.boolean().default(true),
    reason: z.string().trim().max(300).optional()
  })
  .default({ isHidden: true });

export const banUserBodySchema = z
  .object({
    isBanned: z.boolean().default(true)
  })
  .default({ isBanned: true });

export const syncLogsQuerySchema = z.object({
  jobName: z.string().trim().min(1).max(60).optional(),
  status: z.enum(['success', 'failed', 'skipped']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});
