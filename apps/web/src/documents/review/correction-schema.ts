import { parseCalendarDate } from '@lomi/contracts/calendar-date';
import type { FieldType } from '@lomi/contracts/field-type';
import { parseDollars } from '@lomi/contracts/money';
import { z } from 'zod';
import { i18n } from '../../i18n';

const requiredValue = z
  .string()
  .trim()
  .min(1, { error: () => i18n.t('errors.required') });
const numberValue = requiredValue
  .pipe(z.coerce.number({ error: () => i18n.t('errors.number') }))
  .transform((value) => (value === 0 ? 0 : value));

const valueSchemas = {
  string: requiredValue,
  number: numberValue,
  percent: numberValue,
  date: requiredValue.refine((value) => parseCalendarDate(value) !== null, {
    error: () => i18n.t('errors.date'),
  }),
  money: requiredValue.transform((value, ctx) => {
    const cents = parseDollars(value);
    if (typeof cents === 'number') return cents;
    ctx.issues.push({
      code: 'custom',
      input: value,
      message: i18n.t(
        cents === 'overflow' ? 'errors.overflow' : 'errors.money',
      ),
    });
    return z.NEVER;
  }),
};

export function correctionFormSchema(type: FieldType) {
  return z.object({ value: valueSchemas[type], note: z.string().trim() });
}
