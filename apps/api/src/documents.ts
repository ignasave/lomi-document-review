import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from '@lomi/db/client'
import { documents, documentVersions, extractionAttempts, versionReviewProgress } from '@lomi/db/schema'
import type { DocumentType } from '@lomi/contracts/document-type'
import type { DocumentDetail } from '@lomi/contracts/document-detail'
import type { DocumentSummary } from '@lomi/contracts/document-summary'
import type { ReviewField } from '@lomi/contracts/review-field'
import type { UploadAccepted } from '@lomi/contracts/upload-accepted'
import { ApiError, notFound } from './errors.ts'
import type { PdfUpload } from './upload.ts'

function accepted(documentId: string, version: number): UploadAccepted {
  return { documentId, version, status: 'queued' }
}

export async function createDocument({ type, title, file }: PdfUpload & { type: DocumentType }) {
  return db.transaction(async (tx) => {
    const [document] = await tx.insert(documents).values({ type, title }).returning({ id: documents.id })
    await tx.insert(documentVersions).values({ documentId: document.id, versionNumber: 1, pdf: file })
    return accepted(document.id, 1)
  })
}

export async function appendVersion(id: string, file: Buffer) {
  return db.transaction(async (tx) => {
    const [document] = await tx
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.id, id))
      .for('update')
    if (!document) return notFound('Document')
    const [version] = await tx
      .insert(documentVersions)
      .values({
        documentId: id,
        pdf: file,
        versionNumber: sql`(select coalesce(max(${documentVersions.versionNumber}), 0) + 1
        from ${documentVersions} where ${documentVersions.documentId} = ${id})`,
      })
      .returning({ number: documentVersions.versionNumber })
    return accepted(id, version.number)
  })
}

export async function retryVersion(id: string, version: number) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: documentVersions.id, status: documentVersions.status })
      .from(documentVersions)
      .where(and(eq(documentVersions.documentId, id), eq(documentVersions.versionNumber, version)))
      .for('update')
    if (!row) return notFound('Version')
    if (row.status !== 'failed')
      throw new ApiError(409, 'VERSION_NOT_FAILED', 'Only a failed version can be retried.')
    await tx
      .update(documentVersions)
      .set({
        status: 'queued',
        cycle: sql`${documentVersions.cycle} + 1`,
        attemptsUsed: 0,
        currentAttemptId: null,
        errorCode: null,
        errorMessage: null,
        nextAttemptAt: sql`now()`,
      })
      .where(eq(documentVersions.id, row.id))
    return accepted(id, version)
  })
}

function documentSummaries() {
  const latest = db
    .select({
      id: documentVersions.id,
      version: documentVersions.versionNumber,
      status: documentVersions.status,
      currentAttemptId: documentVersions.currentAttemptId,
    })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, documents.id))
    .orderBy(desc(documentVersions.versionNumber))
    .limit(1)
    .as('latest')
  return db
    .select({
      id: documents.id,
      title: documents.title,
      type: documents.type,
      version: latest.version,
      status: latest.status,
      extractionSource: extractionAttempts.source,
      progress: {
        pending: sql<number>`coalesce(${versionReviewProgress.pending}, 0)`,
        approved: sql<number>`coalesce(${versionReviewProgress.approved}, 0)`,
        corrected: sql<number>`coalesce(${versionReviewProgress.corrected}, 0)`,
        carriedOver: sql<number>`coalesce(${versionReviewProgress.carriedOver}, 0)`,
      },
    })
    .from(documents)
    .innerJoinLateral(latest, sql`true`)
    .leftJoin(extractionAttempts, eq(extractionAttempts.id, latest.currentAttemptId))
    .leftJoin(versionReviewProgress, eq(versionReviewProgress.versionId, latest.id))
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  return documentSummaries().orderBy(desc(documents.createdAt), documents.id)
}

export async function readProgress(id: string) {
  const [row] = await documentSummaries().where(eq(documents.id, id))
  if (!row) return notFound('Document')
  return { version: row.version, status: row.status, ...row.progress }
}

// Compare a field with the same key on the previous version, including either review's correction.
function reviewFields(versionId: string, documentId: string, version: number) {
  return sql`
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
    LEFT JOIN document_versions pv ON pv.document_id=${documentId} AND pv.version_number=${version - 1}
    LEFT JOIN extracted_values pf ON pf.version_id=pv.id AND pf.field_key=f.field_key
    LEFT JOIN reviews pr ON pr.value_id=pf.id
    WHERE f.version_id=${versionId} ORDER BY f.field_key`
}

export async function readDetail(id: string, version?: number): Promise<DocumentDetail> {
  return db.transaction(
    async (tx) => {
      const [row] = await tx
        .select({
          id: documents.id,
          type: documents.type,
          title: documents.title,
          version: documentVersions.versionNumber,
          versionId: documentVersions.id,
          status: documentVersions.status,
          pages: documentVersions.pages,
          extractionSource: extractionAttempts.source,
          error: sql<DocumentDetail['error']>`case when ${documentVersions.errorCode} is not null then
        jsonb_build_object('code', ${documentVersions.errorCode}, 'message', ${documentVersions.errorMessage}) end`,
          versions: sql<number[]>`array(select version_number from document_versions
        where document_id=${documents.id} order by version_number desc)`,
        })
        .from(documents)
        .innerJoin(documentVersions, eq(documentVersions.documentId, documents.id))
        .leftJoin(extractionAttempts, eq(extractionAttempts.id, documentVersions.currentAttemptId))
        .where(
          and(
            eq(documents.id, id),
            version === undefined ? undefined : eq(documentVersions.versionNumber, version),
          ),
        )
        .orderBy(desc(documentVersions.versionNumber))
        .limit(1)
      if (!row) return notFound(version === undefined ? 'Document' : 'Version')
      const { versionId, ...detail } = row
      const fields =
        row.status === 'extracted'
          ? (await tx.execute<ReviewField>(reviewFields(versionId, id, row.version))).rows
          : []
      return { ...detail, fields, retryable: detail.status === 'failed' }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
