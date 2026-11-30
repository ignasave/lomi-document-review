import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { fieldTypeSchema } from '@lomi/contracts/field-type';

const fields = z
  .array(
    z.object({
      field: z.string().min(1),
      type: fieldTypeSchema,
    }),
  )
  .nonempty();
const catalogSchema = z.object({
  invoice: fields,
  lease: fields,
  market_report: fields,
});
export const catalog = catalogSchema.parse(
  JSON.parse(
    readFileSync(
      new URL('../../../fixtures/expected-fields.json', import.meta.url),
      'utf8',
    ),
  ),
);
