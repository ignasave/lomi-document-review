import { z } from 'zod';

export const reviewInputSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('approve') }),
  z.strictObject({
    action: z.literal('correct'),
    value: z.union([z.string(), z.number()]),
    note: z.string().optional(),
  }),
  z.strictObject({ action: z.literal('confirm_absence') }),
]);

export type ReviewInput = z.infer<typeof reviewInputSchema>;
