import { z } from 'zod';

export const launchesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  provider: z.string().trim().min(1).max(80).optional(),
  status: z.string().trim().min(1).max(30).optional()
});

export const apodQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be formatted as YYYY-MM-DD')
    .optional()
});
