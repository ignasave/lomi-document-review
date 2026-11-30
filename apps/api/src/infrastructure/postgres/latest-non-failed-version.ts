import { and, desc, eq, ne, type SQLWrapper } from 'drizzle-orm';
import type { DbTransaction } from '@lomi/db/client';
import { documentVersions } from '@lomi/db/schema';

export function latestNonFailedVersion(
  tx: DbTransaction,
  documentId: string | SQLWrapper,
) {
  return tx
    .select({
      version: documentVersions.versionNumber,
      status: documentVersions.status,
    })
    .from(documentVersions)
    .where(
      and(
        eq(documentVersions.documentId, documentId),
        ne(documentVersions.status, 'failed'),
      ),
    )
    .orderBy(desc(documentVersions.versionNumber))
    .limit(1);
}
