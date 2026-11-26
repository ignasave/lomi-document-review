import { pool, transaction } from '@lomi/db/client'
import type { DocumentType } from '@lomi/contracts/document-type'
import type { DocumentDetail } from '@lomi/contracts/document-detail'
import type { DocumentSummary } from '@lomi/contracts/document-summary'
import type { ReviewField } from '@lomi/contracts/review-field'
import type { UploadAccepted } from '@lomi/contracts/upload-accepted'
import { ApiError, notFound } from './errors.js'
import type { PdfUpload } from './upload.js'

function accepted(documentId: string, version: number): UploadAccepted {
  return { documentId, version, status: 'queued' }
}

export async function createDocument({ type, title, file }: PdfUpload & { type: DocumentType }) {
  return transaction(async (db) => {
    const result = await db.query<{ id: string }>(
      'INSERT INTO documents(type, title) VALUES ($1, $2) RETURNING id',
      [type, title],
    )
    const id = result.rows[0]!.id
    await db.query('INSERT INTO document_versions(document_id, version_number, pdf) VALUES ($1,1,$2)', [
      id,
      file,
    ])
    return accepted(id, 1)
  })
}

export async function appendVersion(id: string, file: Buffer) {
  return transaction(async (db) => {
    const doc = await db.query('SELECT id FROM documents WHERE id=$1 FOR UPDATE', [id])
    if (!doc.rowCount) notFound('Document')
    const result = await db.query<{ version_number: number }>(
      `
      INSERT INTO document_versions(document_id,version_number,pdf)
      SELECT $1, COALESCE(max(version_number),0)+1, $2 FROM document_versions WHERE document_id=$1
      RETURNING version_number`,
      [id, file],
    )
    return accepted(id, result.rows[0]!.version_number)
  })
}

export async function retryVersion(id: string, version: number) {
  return transaction(async (db) => {
    const found = await db.query<{ id: string; status: string }>(
      'SELECT id,status FROM document_versions WHERE document_id=$1 AND version_number=$2 FOR UPDATE',
      [id, version],
    )
    const row = found.rows[0]
    if (!row) return notFound('Version')
    if (row.status !== 'failed')
      throw new ApiError(409, 'VERSION_NOT_FAILED', 'Only a failed version can be retried.')
    await db.query(
      `UPDATE document_versions SET status='queued', cycle=cycle+1, attempts_used=0,
       current_attempt_id=NULL, error_code=NULL, error_message=NULL, next_attempt_at=now() WHERE id=$1`,
      [row.id],
    )
    return accepted(id, version)
  })
}

const summaryQuery = `
  SELECT d.id, d.title, d.type, v.version_number AS version, v.status, a.source AS "extractionSource",
    jsonb_build_object('pending',coalesce(p.pending,0),'approved',coalesce(p.approved,0),
      'corrected',coalesce(p.corrected,0),'carriedOver',coalesce(p.carried_over,0)) AS progress
  FROM documents d
  JOIN LATERAL (SELECT * FROM document_versions WHERE document_id=d.id ORDER BY version_number DESC LIMIT 1) v ON true
  LEFT JOIN extraction_attempts a ON a.id=v.current_attempt_id
  LEFT JOIN version_review_progress p ON p.version_id=v.id`

export async function listDocuments() {
  const result = await pool.query<DocumentSummary>(summaryQuery + ' ORDER BY d.created_at DESC, d.id')
  return result.rows
}

export async function readProgress(id: string) {
  const result = await pool.query<DocumentSummary>(summaryQuery + ' WHERE d.id=$1', [id])
  const row = result.rows[0]
  if (!row) return notFound('Document')
  return { version: row.version, status: row.status, ...row.progress }
}

const fieldsQuery = `
  SELECT f.id,f.field_key AS "fieldKey",f.value,coalesce(r.corrected_value,f.value) AS "effectiveValue",
    f.page,f.quote,f.gap_reason AS "gapReason",
    CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('valueId',f.id,'action',r.action,
      'effectiveValue',coalesce(r.corrected_value,f.value),'note',r.note,'sourceReviewId',r.source_review_id) END AS review,
    CASE WHEN pf.id IS NOT NULL THEN jsonb_build_object('value',pf.value,'review',
      CASE WHEN pr.id IS NOT NULL THEN jsonb_build_object('valueId',pf.id,'action',pr.action,
        'effectiveValue',coalesce(pr.corrected_value,pf.value),'note',pr.note,'sourceReviewId',pr.source_review_id) END)
    END AS previous
  FROM extracted_values f
  LEFT JOIN reviews r ON r.value_id=f.id
  LEFT JOIN document_versions pv ON pv.document_id=$2 AND pv.version_number=$3::integer-1
  LEFT JOIN extracted_values pf ON pf.version_id=pv.id AND pf.field_key=f.field_key
  LEFT JOIN reviews pr ON pr.value_id=pf.id
  WHERE f.version_id=$1 ORDER BY f.field_key`

export async function readDetail(id: string, version?: number): Promise<DocumentDetail> {
  return transaction(async (db) => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const result = await db.query<Omit<DocumentDetail, 'fields'> & { versionId: string }>(
      `
      SELECT d.id,d.type,d.title,v.version_number AS version,v.id AS "versionId",v.status,
        v.pages,a.source AS "extractionSource",v.status='failed' AS retryable,
        CASE WHEN v.error_code IS NOT NULL THEN jsonb_build_object('code',v.error_code,'message',v.error_message) END AS error,
        ARRAY(SELECT version_number FROM document_versions WHERE document_id=d.id ORDER BY version_number DESC) AS versions
      FROM documents d JOIN document_versions v ON v.document_id=d.id
      LEFT JOIN extraction_attempts a ON a.id=v.current_attempt_id
      WHERE d.id=$1 AND ($2::integer IS NULL OR v.version_number=$2)
      ORDER BY v.version_number DESC LIMIT 1`,
      [id, version ?? null],
    )
    const row = result.rows[0]
    if (!row) return notFound(version === undefined ? 'Document' : 'Version')
    const { versionId, ...detail } = row
    const fields =
      row.status === 'extracted'
        ? (await db.query<ReviewField>(fieldsQuery, [versionId, id, row.version])).rows
        : []
    return { ...detail, fields }
  })
}
