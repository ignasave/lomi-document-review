import { and, desc, eq, sql } from 'drizzle-orm';
import type { DocumentDetail } from '@lomi/contracts/document-detail';
import type { ReviewField } from '@lomi/contracts/review-field';
import type { db } from '@lomi/db/client';
import {
  documents,
  documentVersions,
  extractionAttempts,
  versionReviewProgress,
} from '@lomi/db/schema';
import type { DocumentQueries } from '../../application/document-queries.ts';
import { canRetryExtraction } from '../../domain/document.ts';
import { latestNonFailedVersion } from './latest-non-failed-version.ts';

function documentSummaries(database: typeof db) {
  const latest = database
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
    .as('latest');
  return database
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
    .leftJoin(
      extractionAttempts,
      eq(extractionAttempts.id, latest.currentAttemptId),
    )
    .leftJoin(
      versionReviewProgress,
      eq(versionReviewProgress.versionId, latest.id),
    );
}

function reviewFields(
  versionId: string,
  documentId: string,
  comparisonVersion: number | null,
) {
  return sql`
    SELECT f.id,f.field_key AS "fieldKey",f.field_type AS "fieldType",
      f.value,coalesce(r.corrected_value,f.value) AS "effectiveValue",
      f.page,f.quote,f.gap_reason AS "gapReason",
      CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('valueId',f.id,'action',r.action,
        'effectiveValue',coalesce(r.corrected_value,f.value),'note',r.note,'sourceReviewId',r.source_review_id) END AS review,
      CASE WHEN pf.id IS NOT NULL THEN jsonb_build_object('version',pv.version_number,'fieldType',pf.field_type,
        'value',pf.value,'page',pf.page,'quote',pf.quote,'review',
        CASE WHEN pr.id IS NOT NULL THEN jsonb_build_object('valueId',pf.id,'action',pr.action,
          'effectiveValue',coalesce(pr.corrected_value,pf.value),'note',pr.note,'sourceReviewId',pr.source_review_id) END)
      END AS previous
    FROM extracted_values f
    LEFT JOIN reviews r ON r.value_id=f.id
    LEFT JOIN document_versions pv ON pv.document_id=${documentId} AND pv.version_number=${comparisonVersion}
    LEFT JOIN extracted_values pf ON pf.version_id=pv.id AND pf.field_key=f.field_key
    LEFT JOIN reviews pr ON pr.value_id=pf.id
    WHERE f.version_id=${versionId} ORDER BY f.field_key`;
}

export function createDocumentQueries(database: typeof db): DocumentQueries {
  return {
    async listDocuments() {
      return documentSummaries(database).orderBy(
        desc(documents.createdAt),
        documents.id,
      );
    },
    async readProgress(id) {
      const [row] = await documentSummaries(database).where(
        eq(documents.id, id),
      );
      if (!row) return undefined;
      return { version: row.version, status: row.status, ...row.progress };
    },
    readDetail(id, version) {
      return database.transaction(
        async (tx) => {
          const candidate = latestNonFailedVersion(tx, documents.id).as(
            'candidate',
          );
          const [row] = await tx
            .select({
              id: documents.id,
              type: documents.type,
              title: documents.title,
              version: documentVersions.versionNumber,
              versionId: documentVersions.id,
              comparisonVersion: documentVersions.comparisonVersionNumber,
              reviewableVersion: sql<
                number | null
              >`case when ${candidate.status}='extracted' then ${candidate.version} end`,
              status: documentVersions.status,
              pages: documentVersions.pages,
              extractionSource: extractionAttempts.source,
              error: sql<
                DocumentDetail['error']
              >`case when ${documentVersions.errorCode} is not null then
                jsonb_build_object('code', ${documentVersions.errorCode}, 'message', ${documentVersions.errorMessage}) end`,
              versions: sql<
                number[]
              >`array(select version_number from document_versions
                where document_id=${documents.id} order by version_number desc)`,
            })
            .from(documents)
            .innerJoin(
              documentVersions,
              eq(documentVersions.documentId, documents.id),
            )
            .leftJoin(
              extractionAttempts,
              eq(extractionAttempts.id, documentVersions.currentAttemptId),
            )
            .leftJoinLateral(candidate, sql`true`)
            .where(
              and(
                eq(documents.id, id),
                version === undefined
                  ? undefined
                  : eq(documentVersions.versionNumber, version),
              ),
            )
            .orderBy(desc(documentVersions.versionNumber))
            .limit(1);
          if (!row) return undefined;
          const { versionId, comparisonVersion, ...detail } = row;
          const fields =
            row.status === 'extracted'
              ? (
                  await tx.execute<ReviewField>(
                    reviewFields(versionId, id, comparisonVersion),
                  )
                ).rows
              : [];
          return {
            ...detail,
            fields,
            retryable: canRetryExtraction(detail.status),
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
  };
}
