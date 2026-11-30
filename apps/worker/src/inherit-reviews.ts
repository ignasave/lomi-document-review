import { and, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { DbTransaction } from '@lomi/db/client';
import { documentVersions, extractedValues, reviews } from '@lomi/db/schema';
import { canCarryReview } from './carry-review.ts';

export async function inheritReviews(
  tx: DbTransaction,
  previousId: string,
  versionId: string,
  pages: string[],
) {
  const current = alias(extractedValues, 'current_field');
  const original = alias(extractedValues, 'reviewed_field');
  const manual = alias(reviews, 'manual_review');
  const candidates = await tx
    .select({
      review: {
        valueId: current.id,
        action: reviews.action,
        correctedValue: reviews.correctedValue,
        note: reviews.note,
        sourceReviewId: manual.id,
      },
      current: {
        value: current.value,
        page: current.page,
        quote: current.quote,
      },
      original: {
        value: original.value,
        page: original.page,
        quote: original.quote,
      },
      originalPages: documentVersions.pages,
    })
    .from(extractedValues)
    .innerJoin(
      current,
      and(
        eq(current.versionId, versionId),
        eq(current.fieldKey, extractedValues.fieldKey),
        eq(current.fieldType, extractedValues.fieldType),
        eq(current.value, extractedValues.value),
      ),
    )
    .innerJoin(reviews, eq(reviews.valueId, extractedValues.id))
    .innerJoin(
      manual,
      eq(manual.id, sql`coalesce(${reviews.sourceReviewId}, ${reviews.id})`),
    )
    .innerJoin(
      original,
      and(
        eq(original.id, manual.valueId),
        eq(original.fieldType, current.fieldType),
      ),
    )
    .innerJoin(documentVersions, eq(documentVersions.id, original.versionId))
    .where(eq(extractedValues.versionId, previousId));

  const inherited = candidates
    .filter((field) =>
      canCarryReview(field.original, field.current, field.originalPages, pages),
    )
    .map((field) => field.review);
  if (inherited.length) await tx.insert(reviews).values(inherited);
}
