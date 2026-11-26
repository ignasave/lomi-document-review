import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { DocumentType } from '@lomi/contracts/document-type'

const fields = z
  .array(
    z.object({
      field: z.string().min(1),
      type: z.enum(['string', 'money', 'date', 'number', 'percent']),
    }),
  )
  .nonempty()
const catalogSchema = z.object({ invoice: fields, lease: fields, market_report: fields })
export const catalog = catalogSchema.parse(
  JSON.parse(readFileSync(new URL('../../../fixtures/expected-fields.json', import.meta.url), 'utf8')),
)
export type FieldType = (typeof catalog)[DocumentType][number]['type']
