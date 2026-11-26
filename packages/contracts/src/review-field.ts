import { z } from 'zod'
import { reviewResultSchema } from './review-result.js'

export const reviewFieldSchema = z.object({
  id: z.string().min(1),
  fieldKey: z.string().min(1),
  value: z.union([z.string(), z.number()]).nullable(),
  effectiveValue: z.union([z.string(), z.number()]).nullable(),
  page: z.number().int().positive().nullable(),
  quote: z.string().nullable(),
  gapReason: z.string().nullable(),
  review: reviewResultSchema.nullable(),
  previous: z
    .object({
      value: z.union([z.string(), z.number()]).nullable(),
      review: reviewResultSchema.nullable(),
    })
    .nullable(),
})

export type ReviewField = z.infer<typeof reviewFieldSchema>
