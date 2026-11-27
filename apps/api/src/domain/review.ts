export interface ReviewableField {
  type: 'string' | 'date' | 'money' | 'number' | 'percent'
  value: string | number | null
}

export type ReviewDecision =
  | { action: 'approve' }
  | { action: 'confirm_absence' }
  | { action: 'correct'; value: string | number; note?: string }

export type ManualReview =
  | { action: 'approve' | 'confirm_absence'; correctedValue: null; note: null }
  | { action: 'correct'; correctedValue: string | number; note: string | null }

function correctionAllowed(type: ReviewableField['type'], value: string | number) {
  if (type === 'string') return typeof value === 'string' && value.trim().length > 0
  if (type === 'date') {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const parsed = new Date(value + 'T00:00:00.000Z')
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  }
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    (type !== 'money' || Number.isSafeInteger(value))
  )
}

export function decideReview(field: ReviewableField, decision: ReviewDecision): ManualReview | undefined {
  if (decision.action === 'approve' && field.value === null) return undefined
  if (decision.action === 'confirm_absence' && field.value !== null) return undefined
  if (decision.action === 'correct') {
    if (!correctionAllowed(field.type, decision.value)) return undefined
    return { action: decision.action, correctedValue: decision.value, note: decision.note ?? null }
  }
  return { action: decision.action, correctedValue: null, note: null }
}
