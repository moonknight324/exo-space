import { z } from 'zod';

export const uploadSignatureSchema = z
  .object({
    folder: z.enum(['sightings', 'posts', 'avatars']).default('sightings')
  })
  .default({ folder: 'sightings' });
