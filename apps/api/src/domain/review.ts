import { parseCalendarDate } from '@lomi/contracts/calendar-date';
import type { FieldType } from '@lomi/contracts/field-type';

export interface ReviewableField {
  type: FieldType;
  value: string | number | null;
}

export type ReviewDecision =
  | { action: 'approve' }
  | { action: 'confirm_absence' }
  | { action: 'correct'; value: string | number; note?: string };

export type ManualReview =
  | { action: 'approve' | 'confirm_absence'; correctedValue: null; note: null }
  | { action: 'correct'; correctedValue: string | number; note: string | null };

function correctionAllowed(
  type: ReviewableField['type'],
  value: string | number,
) {
  if (type === 'string')
    return typeof value === 'string' && value.trim().length > 0;
  if (type === 'date')
    return typeof value === 'string' && parseCalendarDate(value) !== null;
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    (type !== 'money' || Number.isSafeInteger(value))
  );
}

export function decideReview(
  field: ReviewableField,
  decision: ReviewDecision,
): ManualReview | undefined {
  if (decision.action === 'approve' && field.value === null) return undefined;
  if (decision.action === 'confirm_absence' && field.value !== null)
    return undefined;
  if (decision.action === 'correct') {
    if (!correctionAllowed(field.type, decision.value)) return undefined;
    return {
      action: decision.action,
      correctedValue: decision.value,
      note: decision.note ?? null,
    };
  }
  return { action: decision.action, correctedValue: null, note: null };
}
