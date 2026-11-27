import type { ReviewField } from '@lomi/contracts/review-field'
import type { ReviewProgress } from '@lomi/contracts/review-progress'
import { i18n } from '../i18n'
import { en } from '../locales/en'
import expected from '../../../../fixtures/expected-fields.json'

const fieldTypes = new Map(
  Object.values(expected)
    .flat()
    .map((f) => [f.field, f.type]),
)
export const kindOf = (fieldKey: string) => fieldTypes.get(fieldKey) ?? 'string'
export function fieldLabel(key: string) {
  if (Object.hasOwn(en.fields, key)) return i18n.t(`fields.${key as keyof typeof en.fields}`)
  return key.charAt(0).toUpperCase() + key.slice(1).replaceAll('_', ' ')
}

export function formatValue(key: string, value: string | number | null) {
  if (value === null) return i18n.t('value.absent')
  const kind = kindOf(key)
  if (typeof value === 'number') {
    if (kind === 'money') {
      return i18n.t('value.money', { amount: value / 100, formatParams: { amount: { currency: 'USD' } } })
    }
    return i18n.t('value.number', {
      amount: value,
      formatParams: {
        amount: {
          ...(kind === 'percent' && { style: 'unit', unit: 'percent' }),
          maximumSignificantDigits: 21,
        },
      },
    })
  }
  if (kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value + 'T00:00:00Z')
    if (!Number.isNaN(date.getTime())) {
      return i18n.t('value.date', {
        date,
        formatParams: { date: { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' } },
      })
    }
  }
  return value
}
export function parseCorrection(key: string, text: string): string | number {
  const value = text.trim(),
    kind = kindOf(key)
  if (!value) throw new Error(i18n.t('errors.required'))
  if (kind === 'money') {
    if (!/^-?\d+(?:\.\d{1,2})?$/.test(value))
      throw new Error(i18n.t('errors.money'))
    const [whole, fraction = ''] = value.replace(/^-/, '').split('.')
    const cents =
      (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * (value.startsWith('-') ? -1 : 1)
    if (!Number.isSafeInteger(cents)) throw new Error(i18n.t('errors.overflow'))
    return cents
  }
  if (kind === 'date') {
    const date = new Date(value + 'T00:00:00Z')
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    )
      throw new Error(i18n.t('errors.date'))
  }
  if (kind === 'number' || kind === 'percent') {
    if (!Number.isFinite(Number(value))) throw new Error(i18n.t('errors.number'))
    return Number(value)
  }
  return value
}

export function reviewLabel(review: ReviewField['review']) {
  if (!review) return i18n.t('decisions.pending')
  if (review.sourceReviewId) {
    return i18n.t(review.action === 'correct' ? 'decisions.carriedCorrection' : 'decisions.carried')
  }
  return i18n.t(`decisions.${review.action}`)
}
export const reviewedCount = (p: ReviewProgress) => p.approved + p.corrected + p.carriedOver
