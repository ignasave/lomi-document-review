import { z } from 'zod';

export const attemptLeaseSchema = z.object({
  versionId: z.string().min(1),
  attemptId: z.string().min(1),
  leaseExpiresAt: z.string(),
});

export type AttemptLease = z.infer<typeof attemptLeaseSchema>;
