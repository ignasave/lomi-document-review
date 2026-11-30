import { desc, eq, sql } from 'drizzle-orm';
import type { DbTransaction } from '@lomi/db/client';
import {
  documents,
  documentVersions,
  extractedValues,
  reviews,
} from '@lomi/db/schema';
import type { ReviewRepository } from '../../application/reviews.ts';

export function createReviewRepository(tx: DbTransaction): ReviewRepository {
  return {
    async lockFieldDocument(valueId) {
      const [field] = await tx
        .select({
          documentId: documentVersions.documentId,
          version: documentVersions.versionNumber,
          type: extractedValues.fieldType,
          value: extractedValues.value,
        })
        .from(extractedValues)
        .innerJoin(
          documentVersions,
          eq(documentVersions.id, extractedValues.versionId),
        )
        .innerJoin(documents, eq(documents.id, documentVersions.documentId))
        .where(eq(extractedValues.id, valueId))
        .for('update', { of: documents });
      return field;
    },
    async currentVersion(documentId) {
      const [latest] = await tx
        .select({ version: documentVersions.versionNumber })
        .from(documentVersions)
        .where(eq(documentVersions.documentId, documentId))
        .orderBy(desc(documentVersions.versionNumber))
        .limit(1);
      return latest.version;
    },
    async saveReview(valueId, review) {
      await tx
        .insert(reviews)
        .values({ valueId, ...review })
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
        });
    },
  };
}
