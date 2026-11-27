import { desc, eq, sql } from 'drizzle-orm'
import { db } from '@lomi/db/client'
import { documents, documentVersions, extractedValues, reviews } from '@lomi/db/schema'
import type { ReviewInput } from '@lomi/contracts/review-input'
import type { ReviewResult } from '@lomi/contracts/review-result'
import { ApiError, notFound } from './errors.ts'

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
  return db.transaction(async (tx) => {
    const [field] = await tx
      .select({
        documentId: documentVersions.documentId,
        version: documentVersions.versionNumber,
        type: extractedValues.fieldType,
        value: extractedValues.value,
      })
      .from(extractedValues)
      .innerJoin(documentVersions, eq(documentVersions.id, extractedValues.versionId))
      .innerJoin(documents, eq(documents.id, documentVersions.documentId))
      .where(eq(extractedValues.id, id))
      .for('update', { of: documents })
    if (!field) return notFound('Field')
    const [latest] = await tx
      .select({ version: documentVersions.versionNumber })
      .from(documentVersions)
      .where(eq(documentVersions.documentId, field.documentId))
      .orderBy(desc(documentVersions.versionNumber))
      .limit(1)
    const currentVersion = latest.version
    if (currentVersion !== field.version) {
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
      (input.action === 'correct' && !correctionAllowed(field.type, input.value))
    ) {
      throw new ApiError(400, 'INVALID_REVIEW', 'The decision or correction does not match this field.')
    }
    const corrected = input.action === 'correct' ? input.value : null
    const note = input.action === 'correct' ? (input.note ?? null) : null
    await tx
      .insert(reviews)
      .values({ valueId: id, action: input.action, correctedValue: corrected, note })
      .onConflictDoUpdate({
        target: reviews.valueId,
        set: {
          action: sql`excluded.action`,
          correctedValue: sql`excluded.corrected_value`,
          note: sql`excluded.note`,
          sourceReviewId: null,
          updatedAt: sql`now()`,
        },
        setWhere: sql`(${reviews.action}, ${reviews.correctedValue}, ${reviews.note}, ${reviews.sourceReviewId})
          is distinct from (excluded.action, excluded.corrected_value, excluded.note, null::uuid)`,
      })
    return {
      valueId: id,
      action: input.action,
      effectiveValue: corrected ?? field.value,
      note,
      sourceReviewId: null,
    }
  })
}
