import { z } from 'zod';

export const evidenceCandidateSchema = z.object({
  fieldKey: z.string().min(1),
  value: z.union([z.string(), z.number()]).nullable(),
  page: z.number().int().positive().nullable(),
  quote: z.string().nullable(),
  reason: z.string().nullable(),
});

export type EvidenceCandidate = z.infer<typeof evidenceCandidateSchema>;
