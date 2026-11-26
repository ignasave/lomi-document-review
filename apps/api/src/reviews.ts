import { transaction } from '@lomi/db/client'
import type { ReviewInput } from '@lomi/contracts/review-input'
import type { ReviewResult } from '@lomi/contracts/review-result'
import { ApiError, notFound } from './errors.js'

function correctionAllowed(type: string, value: string | number) {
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

export async function reviewValue(id: string, input: ReviewInput): Promise<ReviewResult> {
  return transaction(async (db) => {
    const { rows } = await db.query<{
      document_id: string
      version_number: number
      field_type: string
      value: string | number | null
    }>(
      `SELECT v.document_id,v.version_number,f.field_type,f.value
        FROM extracted_values f JOIN document_versions v ON v.id=f.version_id
        JOIN documents d ON d.id=v.document_id WHERE f.id=$1 FOR UPDATE OF d`,
      [id],
    )
    const field = rows[0]
    if (!field) return notFound('Field')
    const latest = await db.query<{ version: number }>(
      'SELECT max(version_number) AS version FROM document_versions WHERE document_id=$1',
      [field.document_id],
    )
    const currentVersion = latest.rows[0]!.version
    if (currentVersion !== field.version_number) {
      throw new ApiError(
        409,
        'VERSION_NOT_CURRENT',
        'A newer version is available for review.',
        currentVersion,
      )
    }
    if (
      (input.action === 'approve' && field.value === null) ||
      (input.action === 'confirm_absence' && field.value !== null) ||
      (input.action === 'correct' && !correctionAllowed(field.field_type, input.value))
    ) {
      throw new ApiError(400, 'INVALID_REVIEW', 'The decision or correction does not match this field.')
    }
    const corrected = input.action === 'correct' ? input.value : null
    const note = input.action === 'correct' ? (input.note ?? null) : null
    await db.query(
      `INSERT INTO reviews(value_id,action,corrected_value,note) VALUES($1,$2,$3::jsonb,$4)
      ON CONFLICT (value_id) DO UPDATE SET action=excluded.action, corrected_value=excluded.corrected_value,
        note=excluded.note, source_review_id=NULL, updated_at=now()
      WHERE (reviews.action,reviews.corrected_value,reviews.note,reviews.source_review_id)
        IS DISTINCT FROM (excluded.action,excluded.corrected_value,excluded.note,NULL::uuid)`,
      [id, input.action, corrected === null ? null : JSON.stringify(corrected), note],
    )
    return {
      valueId: id,
      action: input.action,
      effectiveValue: corrected ?? field.value,
      note,
      sourceReviewId: null,
    }
  })
}
