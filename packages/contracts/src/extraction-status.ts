import { z } from 'zod';

export const extractionStatusValues = [
  'queued',
  'extracting',
  'extracted',
  'failed',
] as const;
export const extractionStatusSchema = z.enum([
  'queued',
  'extracting',
  'extracted',
  'failed',
]);

export type ExtractionStatus = z.infer<typeof extractionStatusSchema>;
