import type { DocumentType } from '@lomi/contracts/document-type'
import type { ReviewField } from '@lomi/contracts/review-field'
import type { ReviewProgress } from '@lomi/contracts/review-progress'
import expected from '../../../../fixtures/expected-fields.json'

export const typeLabels: Record<DocumentType, string> = {
  invoice: 'Invoice',
  lease: 'Lease',
  market_report: 'Market report',
}
const fieldTypes = new Map(
  Object.values(expected)
    .flat()
    .map((f) => [f.field, f.type]),
)
export const kindOf = (fieldKey: string) => fieldTypes.get(fieldKey) ?? 'string'
export function fieldLabel(key: string) {
  if (key === 'average_rent_1br') return 'Average rent · 1 bedroom'
  return key[0].toUpperCase() + key.slice(1).replaceAll('_', ' ')
}
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const dateFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

export function formatValue(key: string, value: string | number | null) {
  if (value === null) return 'No value found'
  const kind = kindOf(key)
  if (kind === 'money' && typeof value === 'number') return currency.format(value / 100)
  if (kind === 'percent' && typeof value === 'number') return `${value}%`
  if (kind === 'date' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const d = new Date(value + 'T00:00:00Z')
    if (!Number.isNaN(d.getTime())) return dateFormat.format(d)
  }
  return String(value)
}
export function parseCorrection(key: string, text: string): string | number {
  const value = text.trim(),
    kind = kindOf(key)
  if (!value) throw new Error('Enter a corrected value.')
  if (kind === 'money') {
    if (!/^-?\d+(?:\.\d{1,2})?$/.test(value))
      throw new Error('Enter an amount in dollars with up to two decimal places.')
    const [whole, fraction = ''] = value.replace(/^-/, '').split('.')
    const cents =
      (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * (value.startsWith('-') ? -1 : 1)
    if (!Number.isSafeInteger(cents)) throw new Error('Enter a smaller amount.')
    return cents
  }
  if (kind === 'date') {
    const date = new Date(value + 'T00:00:00Z')
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    )
      throw new Error('Enter a valid date.')
  }
  if (kind === 'number' || kind === 'percent') {
    if (!Number.isFinite(Number(value))) throw new Error('Enter a number.')
    return Number(value)
  }
  return value
}

export function reviewLabel(review: ReviewField['review']) {
  if (!review) return 'Pending'
  if (review.sourceReviewId) return 'Carried over'
  return { approve: 'Approved', correct: 'Corrected', confirm_absence: 'Absence confirmed' }[
    review.action
  ]
}
export const reviewedCount = (p: ReviewProgress) => p.approved + p.corrected + p.carriedOver
