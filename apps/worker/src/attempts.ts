import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { db, type DbTransaction } from '@lomi/db/client';
import {
  documentVersions as versions,
  extractionAttempts as attempts,
} from '@lomi/db/schema';
import type { AttemptLease } from '@lomi/contracts/attempt-lease';
import { extractionMessages } from '@lomi/contracts/extraction-messages';
import { ExtractionError, type ExtractionAudit } from './errors.ts';

export const LEASE_MS = 60_000;
export const RENEW_MS = 15_000;
export const MAX_ATTEMPTS = 3;
const MAX_AUTOMATIC_RETRY_DELAY_MS = 5 * 60_000;

const now = sql`clock_timestamp()`;
const leaseDeadline = sql`${now} + ${LEASE_MS}::integer * interval '1 millisecond'`;

// First extractions wait behind older versions. A manual historical retry also
// waits for any later extraction that already owns the document.
const eligible = sql`
  ${versions.status} = 'queued' AND ${versions.nextAttemptAt} <= ${now} AND ${versions.attemptsUsed} < ${MAX_ATTEMPTS}
  AND NOT EXISTS (
    SELECT FROM document_versions other WHERE other.document_id = ${versions.documentId}
      AND other.id <> ${versions.id} AND (other.status = 'extracting' OR
        (other.version_number < ${versions.versionNumber} AND other.status = 'queued'))
  )`;

export function pendingJobs() {
  return db
    .select({
      versionId: versions.id,
      cycle: versions.cycle,
      ordinal: sql<number>`${versions.attemptsUsed} + 1`,
    })
    .from(versions)
    .where(eligible)
    .orderBy(versions.nextAttemptAt, versions.createdAt)
    .limit(100)
    .execute();
}

export function claimAttempt(versionId: string): Promise<AttemptLease | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`
      SELECT id FROM documents
      WHERE id = (SELECT document_id FROM document_versions WHERE id = ${versionId}) FOR UPDATE
    `);
    const [version] = await tx
      .select({ cycle: versions.cycle, attemptsUsed: versions.attemptsUsed })
      .from(versions)
      .where(and(eligible, eq(versions.id, versionId)))
      .for('update');
    if (!version) return null;
    const ordinal = version.attemptsUsed + 1;
    const [attempt] = await tx
      .insert(attempts)
      .values({
        versionId,
        cycle: version.cycle,
        ordinal,
        status: 'running',
        leaseExpiresAt: leaseDeadline,
      })
      .returning({ id: attempts.id, leaseExpiresAt: attempts.leaseExpiresAt });

    await tx
      .update(versions)
      .set({
        status: 'extracting',
        currentAttemptId: attempt.id,
        attemptsUsed: ordinal,
        errorCode: null,
        errorMessage: null,
      })
      .where(eq(versions.id, versionId));
    return {
      versionId,
      attemptId: attempt.id,
      leaseExpiresAt: attempt.leaseExpiresAt!.toISOString(),
    };
  });
}

// All writes by a running worker must still belong to this version and lease.
function currentLease(lease: AttemptLease) {
  return and(
    eq(versions.id, lease.versionId),
    eq(versions.currentAttemptId, attempts.id),
    eq(attempts.id, lease.attemptId),
    eq(versions.status, 'extracting'),
    eq(attempts.status, 'running'),
    gt(attempts.leaseExpiresAt, now),
  );
}

export async function renewLease(lease: AttemptLease) {
  const result = await db
    .update(attempts)
    .set({ leaseExpiresAt: leaseDeadline })
    .from(versions)
    .where(currentLease(lease));
  return result.rowCount === 1;
}

export async function lockCurrent(tx: DbTransaction, lease: AttemptLease) {
  const [row] = await tx
    .select({
      documentId: versions.documentId,
      versionNumber: versions.versionNumber,
      attemptsUsed: versions.attemptsUsed,
    })
    .from(versions)
    .innerJoin(attempts, currentLease(lease))
    .for('update', { of: [versions, attempts] });
  return row;
}

function retryDelay(ordinal: number, retryAfterMs: number) {
  if (retryAfterMs > MAX_AUTOMATIC_RETRY_DELAY_MS) return null;
  return Math.max(ordinal === 1 ? 2_000 : 10_000, retryAfterMs);
}

async function releaseAfterFailure(
  tx: DbTransaction,
  versionId: string,
  code: string,
  message: string,
  delay: number | null,
) {
  await tx
    .update(versions)
    .set({
      status: delay === null ? 'failed' : 'queued',
      errorCode: code,
      errorMessage: message,
      nextAttemptAt: sql`${now} + ${delay ?? 0}::double precision * interval '1 millisecond'`,
    })
    .where(eq(versions.id, versionId));
}

export async function reconcileExpired() {
  await db.transaction(async (tx) => {
    const expired = await tx
      .select({
        versionId: versions.id,
        attemptId: attempts.id,
        attemptsUsed: versions.attemptsUsed,
      })
      .from(versions)
      .innerJoin(attempts, eq(attempts.id, versions.currentAttemptId))
      .where(
        and(
          eq(versions.status, 'extracting'),
          eq(attempts.status, 'running'),
          lte(attempts.leaseExpiresAt, now),
        ),
      )
      .orderBy(attempts.leaseExpiresAt)
      .limit(100)
      .for('update', { of: [versions, attempts], skipLocked: true });
    for (const version of expired) {
      const message = extractionMessages.attemptExpired;
      await tx
        .update(attempts)
        .set({
          status: 'expired',
          finishedAt: now,
          errorCode: 'ATTEMPT_EXPIRED',
          errorMessage: message,
        })
        .where(eq(attempts.id, version.attemptId));
      await releaseAfterFailure(
        tx,
        version.versionId,
        'ATTEMPT_EXPIRED',
        message,
        version.attemptsUsed < MAX_ATTEMPTS
          ? retryDelay(version.attemptsUsed, 0)
          : null,
      );
    }
  });
}

export async function recordRequest(
  lease: AttemptLease,
  model: string,
  request: unknown,
) {
  const result = await db
    .update(attempts)
    .set({ prompt: request, model })
    .from(versions)
    .where(currentLease(lease));
  if (result.rowCount !== 1)
    throw new ExtractionError(
      'ATTEMPT_EXPIRED',
      extractionMessages.attemptSuperseded,
    );
}

export async function finishAudit(
  tx: DbTransaction,
  lease: AttemptLease,
  err: ExtractionError | null,
  audit?: ExtractionAudit,
) {
  const result = await tx
    .update(attempts)
    .set({
      status: err ? 'failed' : 'succeeded',
      model: audit?.model,
      prompt: audit?.request,
      // A provider exchange with an explicit JSON null is distinct from a missing audit.
      rawResponse:
        audit?.response === null
          ? sql`'null'::jsonb`
          : (audit?.response ?? null),
      inputTokens: audit?.usage?.input_tokens ?? null,
      outputTokens: audit?.usage?.output_tokens ?? null,
      durationMs: audit?.durationMs ?? null,
      errorCode: err?.code ?? null,
      errorMessage: err?.message ?? null,
      finishedAt: now,
    })
    .where(
      and(
        eq(attempts.id, lease.attemptId),
        eq(attempts.status, 'running'),
        gt(attempts.leaseExpiresAt, now),
      ),
    );
  // Roll back the enclosing transaction (including earlier INSERTs) if the lease expired during publication.
  if (result.rowCount !== 1)
    throw new ExtractionError(
      'ATTEMPT_EXPIRED',
      extractionMessages.attemptSuperseded,
    );
}

export function completeFailure(lease: AttemptLease, err: ExtractionError) {
  return db.transaction(async (tx) => {
    const version = await lockCurrent(tx, lease);
    if (!version) return false;
    const delay =
      err.transient && version.attemptsUsed < MAX_ATTEMPTS
        ? retryDelay(version.attemptsUsed, err.retryAfterMs)
        : null;
    await releaseAfterFailure(
      tx,
      lease.versionId,
      err.code,
      err.message,
      delay,
    );
    await finishAudit(tx, lease, err, err.audit);
    return true;
  });
}
