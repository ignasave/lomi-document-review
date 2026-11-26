import { pool, transaction } from '@lomi/db/client'
import type { PoolClient } from 'pg'
import type { DocumentType } from '@lomi/contracts/document-type'
import type { ValidatedField } from '@lomi/contracts/validated-field'
import type { AttemptLease } from '@lomi/contracts/attempt-lease'
import { catalog } from './catalog.js'
import { canCarryReview } from './carry-review.js'
import { ExtractionError, type ExtractionAudit } from './errors.js'
import { completeFailure, finishAudit, lockCurrent, recordRequest } from './attempts.js'
import { readPdfPages } from './read-pdf-pages.js'
import { extractWithOpenAI, MODEL } from './openai.js'
import { validateEvidence } from './validate-evidence.js'

export async function insertFields(
  db: PoolClient,
  versionId: string,
  type: DocumentType,
  fields: ValidatedField[],
) {
  const ids = new Map<string, string>()
  const kinds = new Map(catalog[type].map((f) => [f.field, f.type]))
  for (const f of fields) {
    const result = await db.query(
      `INSERT INTO extracted_values (version_id,field_key,field_type,value,page,quote,gap_reason)
      VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7) RETURNING id`,
      [
        versionId,
        f.fieldKey,
        kinds.get(f.fieldKey),
        f.value === null ? null : JSON.stringify(f.value),
        f.page,
        f.quote,
        f.reason,
      ],
    )
    ids.set(f.fieldKey, result.rows[0].id)
  }
  return ids
}

export async function publishExtraction(
  lease: AttemptLease,
  type: DocumentType,
  pages: string[],
  fields: ValidatedField[],
  audit: ExtractionAudit,
) {
  return transaction(async (db) => {
    const v = await lockCurrent(db, lease)
    if (!v) return false
    const ids = await insertFields(db, lease.versionId, type, fields)
    const previous = await db.query(
      `SELECT p.pages, f.field_key,f.page,f.quote,f.value,
      r.id AS review_id,r.source_review_id,r.action,r.corrected_value,r.note FROM document_versions p
      JOIN extracted_values f ON f.version_id=p.id JOIN reviews r ON r.value_id=f.id
      WHERE p.document_id=$1 AND p.version_number=$2 AND p.status='extracted'`,
      [v.document_id, v.version_number - 1],
    )
    const byKey = new Map(fields.map((f) => [f.fieldKey, f]))
    for (const prior of previous.rows) {
      const current = byKey.get(prior.field_key)
      if (!current || !canCarryReview(prior, current, prior.pages, pages)) continue
      await db.query(
        `INSERT INTO reviews(value_id,action,corrected_value,note,source_review_id)
        VALUES ($1,$2,$3::jsonb,$4,$5)`,
        [
          ids.get(current.fieldKey),
          prior.action,
          prior.corrected_value === null ? null : JSON.stringify(prior.corrected_value),
          prior.note,
          prior.source_review_id ?? prior.review_id,
        ],
      )
    }
    await db.query(
      `UPDATE document_versions SET status='extracted',pages=$2,error_code=NULL,error_message=NULL WHERE id=$1`,
      [lease.versionId, pages],
    )
    await finishAudit(db, lease, null, audit)
    return true
  })
}

export async function runAttempt(lease: AttemptLease) {
  const { rows } = await pool.query<{ pdf: Buffer; type: DocumentType }>(
    `SELECT v.pdf,d.type FROM document_versions v
    JOIN documents d ON d.id=v.document_id WHERE v.id=$1 AND v.current_attempt_id=$2 AND v.status='extracting'`,
    [lease.versionId, lease.attemptId],
  )
  if (!rows.length) return
  const { pdf, type } = rows[0]
  try {
    const pages = await readPdfPages(pdf)
    const result = await extractWithOpenAI(type, pages, {
      onRequest: (request) => recordRequest(lease, MODEL, request),
    })
    await publishExtraction(lease, type, pages, validateEvidence(type, pages, result.fields), result)
  } catch (err) {
    // Database failures must escape to the queue. The durable lease will be reclaimed.
    if (!(err instanceof ExtractionError)) throw err
    await completeFailure(lease, err)
  }
}
