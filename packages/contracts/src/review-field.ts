import { z } from 'zod';
import { fieldTypeSchema } from './field-type.ts';
import { reviewResultSchema } from './review-result.ts';

export const reviewFieldSchema = z.object({
  id: z.string().min(1),
  fieldKey: z.string().min(1),
  fieldType: fieldTypeSchema,
  value: z.union([z.string(), z.number()]).nullable(),
  effectiveValue: z.union([z.string(), z.number()]).nullable(),
  page: z.number().int().positive().nullable(),
  quote: z.string().nullable(),
  gapReason: z.string().nullable(),
  review: reviewResultSchema.nullable(),
  previous: z
    .object({
      version: z.number().int().positive(),
      fieldType: fieldTypeSchema,
      value: z.union([z.string(), z.number()]).nullable(),
      page: z.number().int().positive().nullable(),
      quote: z.string().nullable(),
      review: reviewResultSchema.nullable(),
    })
    .nullable(),
});

export type ReviewField = z.infer<typeof reviewFieldSchema>;
