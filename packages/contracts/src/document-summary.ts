import { z } from 'zod';
import { documentTypeSchema } from './document-type.ts';
import { extractionStatusSchema } from './extraction-status.ts';
import { reviewProgressSchema } from './review-progress.ts';

export const documentSummarySchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  type: documentTypeSchema,
  version: z.number().int().positive(),
  status: extractionStatusSchema,
  extractionSource: z.enum(['recorded', 'live']).nullable(),
  progress: reviewProgressSchema,
});

export type DocumentSummary = z.infer<typeof documentSummarySchema>;
