import { z } from 'zod';
import { reviewFieldSchema } from './review-field.ts';
import { documentTypeSchema } from './document-type.ts';
import { extractionStatusSchema } from './extraction-status.ts';

export const documentDetailSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  type: documentTypeSchema,
  version: z.number().int().positive(),
  reviewableVersion: z.number().int().positive().nullable(),
  status: extractionStatusSchema,
  extractionSource: z.enum(['recorded', 'live']).nullable(),
  versions: z.array(z.number().int().positive()),
  pages: z.array(z.string()),
  fields: z.array(reviewFieldSchema),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  retryable: z.boolean(),
});

export type DocumentDetail = z.infer<typeof documentDetailSchema>;
