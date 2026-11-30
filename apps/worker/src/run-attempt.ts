import { and, eq } from 'drizzle-orm';
import { db, type DbTransaction } from '@lomi/db/client';
import {
  documents,
  documentVersions,
  extractedValues,
  reviews,
} from '@lomi/db/schema';
import type { DocumentType } from '@lomi/contracts/document-type';
import type { ValidatedField } from '@lomi/contracts/validated-field';
import type { AttemptLease } from '@lomi/contracts/attempt-lease';
import { catalog } from './catalog.ts';
import { canCarryReview } from './carry-review.ts';
import { ExtractionError, type ExtractionAudit } from './errors.ts';
import {
  completeFailure,
  finishAudit,
  lockCurrent,
  recordRequest,
} from './attempts.ts';
import { readPdfPages } from './read-pdf-pages.ts';
import { extractWithOpenAI, MODEL } from './openai.ts';
import { validateEvidence } from './validate-evidence.ts';

export async function insertFields(
  tx: DbTransaction,
  versionId: string,
  type: DocumentType,
  fields: ValidatedField[],
) {
  if (!fields.length) return new Map<string, string>();
  const kinds = new Map(
    catalog[type].map((field) => [field.field, field.type]),
  );
  const inserted = await tx
    .insert(extractedValues)
    .values(
      fields.map((field) => ({
        versionId,
        fieldKey: field.fieldKey,
        fieldType: kinds.get(field.fieldKey)!,
        value: field.value,
        page: field.page,
        quote: field.quote,
        gapReason: field.reason,
      })),
    )
    .returning({ fieldKey: extractedValues.fieldKey, id: extractedValues.id });
  return new Map(inserted.map((field) => [field.fieldKey, field.id]));
}

export function publishExtraction(
  lease: AttemptLease,
  type: DocumentType,
  pages: string[],
  fields: ValidatedField[],
  audit: ExtractionAudit,
) {
  return db.transaction(async (tx) => {
    const version = await lockCurrent(tx, lease);
    if (!version) return false;
    const ids = await insertFields(tx, lease.versionId, type, fields);
    const previous = await tx
      .select({
        pages: documentVersions.pages,
        fieldKey: extractedValues.fieldKey,
        page: extractedValues.page,
        quote: extractedValues.quote,
        value: extractedValues.value,
        reviewId: reviews.id,
        sourceReviewId: reviews.sourceReviewId,
        action: reviews.action,
        correctedValue: reviews.correctedValue,
        note: reviews.note,
      })
      .from(documentVersions)
      .innerJoin(
        extractedValues,
        eq(extractedValues.versionId, documentVersions.id),
      )
      .innerJoin(reviews, eq(reviews.valueId, extractedValues.id))
      .where(
        and(
          eq(documentVersions.documentId, version.documentId),
          eq(documentVersions.versionNumber, version.versionNumber - 1),
          eq(documentVersions.status, 'extracted'),
        ),
      );
    const byKey = new Map(fields.map((field) => [field.fieldKey, field]));
    for (const prior of previous) {
      const current = byKey.get(prior.fieldKey);
      if (!current || !canCarryReview(prior, current, prior.pages, pages))
        continue;
      await tx.insert(reviews).values({
        valueId: ids.get(current.fieldKey)!,
        action: prior.action,
        correctedValue: prior.correctedValue,
        note: prior.note,
        sourceReviewId: prior.sourceReviewId ?? prior.reviewId,
      });
    }
    await tx
      .update(documentVersions)
      .set({
        status: 'extracted',
        pages,
        errorCode: null,
        errorMessage: null,
      })
      .where(eq(documentVersions.id, lease.versionId));
    await finishAudit(tx, lease, null, audit);
    return true;
  });
}

export async function runAttempt(lease: AttemptLease) {
  const [version] = await db
    .select({ pdf: documentVersions.pdf, type: documents.type })
    .from(documentVersions)
    .innerJoin(documents, eq(documents.id, documentVersions.documentId))
    .where(
      and(
        eq(documentVersions.id, lease.versionId),
        eq(documentVersions.currentAttemptId, lease.attemptId),
        eq(documentVersions.status, 'extracting'),
      ),
    );
  if (!version) return;
  const { pdf, type } = version;
  try {
    const pages = await readPdfPages(pdf);
    const result = await extractWithOpenAI(type, pages, {
      onRequest: (request) => recordRequest(lease, MODEL, request),
    });
    await publishExtraction(
      lease,
      type,
      pages,
      validateEvidence(type, pages, result.fields),
      result,
    );
  } catch (err) {
    // Database failures must escape to the queue. The durable lease will be reclaimed.
    if (!(err instanceof ExtractionError)) throw err;
    await completeFailure(lease, err);
  }
}
