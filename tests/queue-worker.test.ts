import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, it, vi } from 'vitest';

const postgres = process.env.TEST_DATABASE_URL;
const redis = process.env.TEST_REDIS_URL;

it.skipIf(!postgres || !redis)(
  'dispatches a durable row through Redis and records a terminal PDF failure',
  async () => {
    const schema = 'queue_test_' + randomUUID().replaceAll('-', '');
    const admin = new pg.Client({ connectionString: postgres });
    await admin.connect();
    let worker: { close: () => Promise<void> } | undefined;
    let database: pg.Pool | undefined;
    try {
      await admin.query('CREATE SCHEMA ' + schema);
      const url = new URL(postgres!);
      url.searchParams.set('options', '-c search_path=' + schema);
      vi.stubEnv('DATABASE_URL', url.toString());
      const { pool } = await import('../packages/db/src/client.ts');
      database = pool;
      const { runMigrations } = await import('../packages/db/src/migrate.ts');
      await runMigrations();
      const doc = 'queue-' + randomUUID();
      await pool.query(
        "INSERT INTO documents(id,type,title) VALUES ($1,'invoice','Broken PDF')",
        [doc],
      );
      const version = await pool.query<{ id: string }>(
        'INSERT INTO document_versions(document_id,version_number,pdf) VALUES ($1,1,$2) RETURNING id',
        [doc, Buffer.from('%PDF-1.7\ninvalid trailer')],
      );
      const { startQueueWorker } = await import('../apps/worker/src/queue.ts');
      const { runAttempt } = await import('../apps/worker/src/run-attempt.ts');
      worker = startQueueWorker(redis!, runAttempt);
      await vi.waitFor(
        async () => {
          const result = await pool.query(
            `SELECT v.status, v.error_code, a.status AS attempt, v.attempts_used
         FROM document_versions v JOIN extraction_attempts a ON a.id=v.current_attempt_id WHERE v.id=$1`,
            [version.rows[0].id],
          );
          expect(result.rows).toEqual([
            {
              status: 'failed',
              error_code: 'PDF_PARSE_FAILED',
              attempt: 'failed',
              attempts_used: 1,
            },
          ]);
        },
        { timeout: 10_000 },
      );
    } finally {
      await worker?.close();
      await database?.end();
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      await admin.end();
      vi.unstubAllEnvs();
    }
  },
);
