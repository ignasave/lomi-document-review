import { z } from 'zod';

export const reviewProgressSchema = z.object({
  pending: z.number().int().nonnegative(),
  approved: z.number().int().nonnegative(),
  corrected: z.number().int().nonnegative(),
  carriedOver: z.number().int().nonnegative(),
});

export type ReviewProgress = z.infer<typeof reviewProgressSchema>;
