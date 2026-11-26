import { pool, transaction } from '@lomi/db/client'
import type { PoolClient } from 'pg'
import type { AttemptLease } from '@lomi/contracts/attempt-lease'
import { ExtractionError, type ExtractionAudit } from './errors.js'

export const LEASE_MS = 60_000
export const RENEW_MS = 15_000
export const MAX_ATTEMPTS = 3

// First extractions wait behind older versions. A manual historical retry also
// waits for any later extraction that already owns the document.
const eligible = `
  v.status = 'queued' AND v.next_attempt_at <= clock_timestamp() AND v.attempts_used < $1
  AND NOT EXISTS (
    SELECT FROM document_versions other WHERE other.document_id = v.document_id
      AND other.id <> v.id AND (other.status = 'extracting' OR
        (other.version_number < v.version_number AND other.status = 'queued'))
  )`

export async function pendingJobs() {
  const { rows } = await pool.query<{ versionId: string; cycle: number; ordinal: number }>(
    `
    SELECT v.id AS "versionId", v.cycle, v.attempts_used + 1 AS ordinal FROM document_versions v
    WHERE ${eligible} ORDER BY v.next_attempt_at, v.created_at LIMIT 100`,
    [MAX_ATTEMPTS],
  )
  return rows
}

export async function claimAttempt(versionId: string): Promise<AttemptLease | null> {
  return transaction(async (db) => {
    await db.query(
      'SELECT id FROM documents WHERE id = (SELECT document_id FROM document_versions WHERE id = $1) FOR UPDATE',
      [versionId],
    )
    const { rows } = await db.query(
      `SELECT v.cycle, v.attempts_used FROM document_versions v WHERE ${eligible} AND v.id=$2 FOR UPDATE`,
      [MAX_ATTEMPTS, versionId],
    )
    if (!rows.length) return null
    const { cycle, attempts_used } = rows[0]
    const attempt = await db.query(
      `INSERT INTO extraction_attempts (version_id,cycle,ordinal,status,lease_expires_at)
      VALUES ($1,$2,$3,'running',clock_timestamp()+$4::integer*interval '1 millisecond') RETURNING id,lease_expires_at`,
      [versionId, cycle, attempts_used + 1, LEASE_MS],
    )
    const { id, lease_expires_at } = attempt.rows[0]
    await db.query(
      `UPDATE document_versions SET status='extracting',current_attempt_id=$2,attempts_used=attempts_used+1,
      error_code=NULL,error_message=NULL WHERE id=$1`,
      [versionId, id],
    )
    return { versionId, attemptId: id, leaseExpiresAt: lease_expires_at.toISOString() }
  })
}

export async function renewLease(lease: AttemptLease) {
  const r = await pool.query(
    `UPDATE extraction_attempts a SET lease_expires_at=clock_timestamp()+$3::integer*interval '1 millisecond'
    FROM document_versions v WHERE v.id=$1 AND v.current_attempt_id=a.id AND a.id=$2 AND a.status='running'
      AND v.status='extracting' AND a.lease_expires_at>clock_timestamp()`,
    [lease.versionId, lease.attemptId, LEASE_MS],
  )
  return r.rowCount === 1
}

export async function lockCurrent(db: PoolClient, lease: AttemptLease) {
  const { rows } = await db.query(
    `SELECT v.document_id, v.version_number, v.attempts_used FROM document_versions v
    JOIN extraction_attempts a ON a.id=v.current_attempt_id WHERE v.id=$1 AND a.id=$2 AND v.status='extracting'
    AND a.status='running' AND a.lease_expires_at>clock_timestamp() FOR UPDATE OF v,a`,
    [lease.versionId, lease.attemptId],
  )
  return rows[0]
}

function retryDelay(ordinal: number, retryAfterMs: number) {
  return Math.max(ordinal === 1 ? 2_000 : 10_000, retryAfterMs)
}

async function releaseAfterFailure(
  db: PoolClient,
  versionId: string,
  code: string,
  message: string,
  delay: number | null,
) {
  await db.query(
    `UPDATE document_versions SET status=CASE WHEN $4::double precision IS NULL THEN 'failed' ELSE 'queued' END,
    error_code=$2,error_message=$3,next_attempt_at=clock_timestamp()+COALESCE($4::double precision,0)*interval '1 millisecond'
    WHERE id=$1`,
    [versionId, code, message, delay],
  )
}

export async function reconcileExpired() {
  await transaction(async (db) => {
    const { rows } =
      await db.query(`SELECT v.id,v.current_attempt_id,v.attempts_used FROM document_versions v
      JOIN extraction_attempts a ON a.id=v.current_attempt_id WHERE v.status='extracting' AND a.status='running'
      AND a.lease_expires_at<=clock_timestamp() ORDER BY a.lease_expires_at LIMIT 100 FOR UPDATE OF v,a SKIP LOCKED`)
    for (const v of rows) {
      const message = 'The extraction worker stopped responding.'
      await db.query(
        `UPDATE extraction_attempts SET status='expired',finished_at=clock_timestamp(),
        error_code='ATTEMPT_EXPIRED',error_message=$2 WHERE id=$1`,
        [v.current_attempt_id, message],
      )
      await releaseAfterFailure(
        db,
        v.id,
        'ATTEMPT_EXPIRED',
        message,
        v.attempts_used < MAX_ATTEMPTS ? retryDelay(v.attempts_used, 0) : null,
      )
    }
  })
}

export async function recordRequest(lease: AttemptLease, model: string, request: unknown) {
  const result = await pool.query(
    `UPDATE extraction_attempts a SET prompt=$3::jsonb,model=$4 FROM document_versions v
    WHERE v.id=$1 AND a.id=$2 AND v.current_attempt_id=a.id AND v.status='extracting' AND a.status='running'
    AND a.lease_expires_at>clock_timestamp()`,
    [lease.versionId, lease.attemptId, JSON.stringify(request), model],
  )
  if (result.rowCount !== 1)
    throw new ExtractionError('ATTEMPT_EXPIRED', 'The extraction attempt is no longer current.')
}

export async function finishAudit(
  db: PoolClient,
  lease: AttemptLease,
  err: ExtractionError | null,
  audit?: ExtractionAudit,
) {
  const result = await db.query(
    `UPDATE extraction_attempts SET status=$2,model=coalesce($3,model),prompt=coalesce($4::jsonb,prompt),
    raw_response=$5::jsonb,input_tokens=$6,output_tokens=$7,duration_ms=$8,error_code=$9,error_message=$10,finished_at=clock_timestamp()
    WHERE id=$1 AND status='running' AND lease_expires_at>clock_timestamp()`,
    [
      lease.attemptId,
      err ? 'failed' : 'succeeded',
      audit?.model,
      JSON.stringify(audit?.request),
      JSON.stringify(audit?.response),
      audit?.usage?.input_tokens,
      audit?.usage?.output_tokens,
      audit?.durationMs,
      err?.code,
      err?.message,
    ],
  )
  // Roll back the enclosing transaction (including earlier INSERTs) if the lease expired during publication.
  if (result.rowCount !== 1)
    throw new ExtractionError('ATTEMPT_EXPIRED', 'The extraction attempt is no longer current.')
}

export async function completeFailure(lease: AttemptLease, err: ExtractionError) {
  return transaction(async (db) => {
    const v = await lockCurrent(db, lease)
    if (!v) return false
    const delay =
      err.transient && v.attempts_used < MAX_ATTEMPTS
        ? retryDelay(v.attempts_used, err.retryAfterMs)
        : null
    await releaseAfterFailure(db, lease.versionId, err.code, err.message, delay)
    await finishAudit(db, lease, err, err.audit)
    return true
  })
}
