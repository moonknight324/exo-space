import { z } from 'zod';

export const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, 'Search query must be at least 2 characters')
    .max(120),
  limit: z.coerce.number().int().min(1).max(25).default(10)
});
