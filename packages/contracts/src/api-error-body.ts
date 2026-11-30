import { z } from 'zod';

export const apiErrorBodySchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  requestId: z.string().min(1),
  currentVersion: z.number().int().positive().optional(),
});

export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;
