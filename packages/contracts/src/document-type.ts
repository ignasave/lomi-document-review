import { z } from 'zod';

export const documentTypeValues = [
  'invoice',
  'lease',
  'market_report',
] as const;
export const documentTypeSchema = z.enum(['invoice', 'lease', 'market_report']);

export type DocumentType = z.infer<typeof documentTypeSchema>;
