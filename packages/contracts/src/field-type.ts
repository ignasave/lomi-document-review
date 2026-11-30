import { z } from 'zod';

export const fieldTypeValues = [
  'string',
  'date',
  'money',
  'number',
  'percent',
] as const;
export const fieldTypeSchema = z.enum(fieldTypeValues);
export type FieldType = z.infer<typeof fieldTypeSchema>;
