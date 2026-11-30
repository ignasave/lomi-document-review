import { and, eq, sql } from 'drizzle-orm';
import type { DbTransaction } from '@lomi/db/client';
import { documents, documentVersions } from '@lomi/db/schema';
import type { DocumentRepository } from '../../application/documents.ts';

export function createDocumentRepository(
  tx: DbTransaction,
): DocumentRepository {
  return {
    async insertDocument(type, title) {
      const [row] = await tx
        .insert(documents)
        .values({ type, title })
        .returning({ id: documents.id });
      return row.id;
    },

    async lockDocument(documentId) {
      const [row] = await tx
        .select({ id: documents.id })
        .from(documents)
        .where(eq(documents.id, documentId))
        .for('update');
      return row !== undefined;
    },

    async insertNextVersion(documentId, file) {
      const [row] = await tx
        .insert(documentVersions)
        .values({
          documentId,
          pdf: Buffer.from(file.buffer, file.byteOffset, file.byteLength),
          versionNumber: sql`(select coalesce(max(${documentVersions.versionNumber}), 0) + 1
            from ${documentVersions} where ${documentVersions.documentId} = ${documentId})`,
        })
        .returning({ number: documentVersions.versionNumber });
      return row.number;
    },

    async lockVersion(documentId, version) {
      const [row] = await tx
        .select({ id: documentVersions.id, status: documentVersions.status })
        .from(documentVersions)
        .where(
          and(
            eq(documentVersions.documentId, documentId),
            eq(documentVersions.versionNumber, version),
          ),
        )
        .for('update');
      return row;
    },

    async requeueVersion(versionId) {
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
        .where(eq(documentVersions.id, versionId));
    },
  };
}
