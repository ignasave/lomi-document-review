import { z } from 'zod';

export const reviewResultSchema = z.object({
  valueId: z.string().min(1),
  action: z.enum(['approve', 'correct', 'confirm_absence']),
  effectiveValue: z.union([z.string(), z.number()]).nullable(),
  note: z.string().nullable(),
  sourceReviewId: z.string().nullable(),
});

export type ReviewResult = z.infer<typeof reviewResultSchema>;
