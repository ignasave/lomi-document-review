import { parseCalendarDate } from '@lomi/contracts/calendar-date';
import type { FieldType } from '@lomi/contracts/field-type';
import { centsToDollars, parseDollars } from '@lomi/contracts/money';
import type { ReviewField } from '@lomi/contracts/review-field';
import type { ReviewProgress } from '@lomi/contracts/review-progress';
import { i18n } from '../i18n';
import { en } from '../locales/en';

export function fieldLabel(key: string) {
  if (Object.hasOwn(en.fields, key))
    return i18n.t(`fields.${key as keyof typeof en.fields}`);
  return key.charAt(0).toUpperCase() + key.slice(1).replaceAll('_', ' ');
}

export function formatValue(type: FieldType, value: string | number | null) {
  if (value === null) return i18n.t('value.absent');
  if (typeof value === 'number') {
    if (type === 'money')
      return i18n.t('value.money', { amount: centsToDollars(value) });
    return i18n.t(type === 'percent' ? 'value.percent' : 'value.number', {
      amount: value === 0 ? 0 : value,
    });
  }
  if (type === 'date') {
    const date = parseCalendarDate(value);
    if (date) return i18n.t('value.date', { date });
  }
  return value;
}

export function parseCorrection(
  type: FieldType,
  text: string,
): string | number {
  const value = text.trim();
  if (!value) throw new Error(i18n.t('errors.required'));
  if (type === 'money') {
    const cents = parseDollars(value);
    if (cents === 'invalid') throw new Error(i18n.t('errors.money'));
    if (cents === 'overflow') throw new Error(i18n.t('errors.overflow'));
    return cents;
  }
  if (type === 'date' && !parseCalendarDate(value))
    throw new Error(i18n.t('errors.date'));
  if (type === 'number' || type === 'percent') {
    const number = Number(value);
    if (!Number.isFinite(number)) throw new Error(i18n.t('errors.number'));
    return number === 0 ? 0 : number;
  }
  return value;
}

export function reviewLabel(review: ReviewField['review']) {
  if (!review) return i18n.t('decisions.pending');
  if (review.sourceReviewId) {
    return i18n.t(
      review.action === 'correct'
        ? 'decisions.carriedCorrection'
        : 'decisions.carried',
    );
  }
  return i18n.t(`decisions.${review.action}`);
}
export const reviewedCount = (p: ReviewProgress) =>
  p.approved + p.corrected + p.carriedOver;
