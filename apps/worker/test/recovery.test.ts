import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Queue } from 'bullmq';
import type { ValidatedField } from '@lomi/contracts/validated-field';
import type { VersionJob } from '@lomi/contracts/version-job';
import { ExtractionError, type ExtractionAudit } from '../src/errors.ts';

const audit: ExtractionAudit = {
  request: { model: 'test' },
  response: { id: 'controlled' },
  model: 'test',
  usage: { input_tokens: 4, output_tokens: 2 },
  durationMs: 10,
};
const f: ValidatedField = {
  fieldKey: 'vendor_name',
  value: 'Meridian',
  page: 1,
  quote: 'Meridian',
  reason: null,
};
const docs: string[] = [];
const testUrl = process.env.TEST_DATABASE_URL;
let db: typeof import('@lomi/db/client');
let attempts: typeof import('../src/attempts.ts');
let runtime: typeof import('../src/run-attempt.ts');

async function addDocument() {
  const id = 'worker-test-' + randomUUID();
  await db.pool.query(
    "INSERT INTO documents (id,type,title) VALUES ($1,'invoice','Recovery test')",
    [id],
  );
  docs.push(id);
  return id;
}
async function version(id: string, n: number) {
  const result = await db.pool.query(
    'INSERT INTO document_versions (document_id,version_number,pdf) VALUES ($1,$2,$3) RETURNING id',
    [id, n, Buffer.from('%PDF-test')],
  );
  return result.rows[0].id as string;
}
async function expire(attemptId: string) {
  await db.pool.query(
    "UPDATE extraction_attempts SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
    [attemptId],
  );
}
async function makeEligible(versionId: string) {
  await db.pool.query(
    'UPDATE document_versions SET next_attempt_at=now() WHERE id=$1',
    [versionId],
  );
}

describe.skipIf(!testUrl)('durable extraction with Postgres', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = testUrl;
    db = await import('@lomi/db/client');
    const { runMigrations } = await import('@lomi/db/migrate');
    await runMigrations();
    attempts = await import('../src/attempts.ts');
    runtime = await import('../src/run-attempt.ts');
  });
  afterEach(async () => {
    await db.pool.query('DELETE FROM documents WHERE id=ANY($1::text[])', [
      docs.splice(0),
    ]);
  });
  afterAll(async () => {
    await db.pool.end();
  });
  it('exclusively claims in order, recovers expired leases and fences late writes', async () => {
    const id = await addDocument(),
      one = await version(id, 1),
      two = await version(id, 2);
    expect(await attempts.claimAttempt(two)).toBeNull();
    const claims = await Promise.all([
      attempts.claimAttempt(one),
      attempts.claimAttempt(one),
    ]);
    const winners = claims.filter((c) => c !== null);
    expect(winners).toHaveLength(1);
    const a = winners[0]!;
    expect(await attempts.renewLease(a)).toBe(true);
    await expire(a.attemptId);
    expect(await attempts.renewLease(a)).toBe(false);
    await attempts.reconcileExpired();
    expect(await attempts.claimAttempt(one)).toBeNull(); // durable backoff
    await makeEligible(one);
    const b = (await attempts.claimAttempt(one))!;
    expect(
      await runtime.publishExtraction(b, 'invoice', ['Meridian'], [f], audit),
    ).toBe(true);
    await db.pool.query(
      `INSERT INTO reviews(value_id,action,corrected_value,note)
       SELECT id,'correct',$2::jsonb,'Verified vendor name' FROM extracted_values WHERE version_id=$1`,
      [one, JSON.stringify('Meridian LLC')],
    );
    const readSnapshot = async () =>
      (
        await db.pool.query(
          `SELECT v.status, v.current_attempt_id, v.pages, f.id AS field_id, f.value,
           r.id AS review_id, r.action, r.corrected_value, r.note
         FROM document_versions v LEFT JOIN extracted_values f ON f.version_id=v.id
         LEFT JOIN reviews r ON r.value_id=f.id WHERE v.id=$1 ORDER BY f.id`,
          [one],
        )
      ).rows;
    const before = await readSnapshot();
    expect(before).toEqual([
      {
        status: 'extracted',
        current_attempt_id: b.attemptId,
        pages: ['Meridian'],
        field_id: expect.any(String),
        value: 'Meridian',
        review_id: expect.any(String),
        action: 'correct',
        corrected_value: 'Meridian LLC',
        note: 'Verified vendor name',
      },
    ]);
    expect(await attempts.claimAttempt(one)).toBeNull();
    expect(
      await runtime.publishExtraction(b, 'invoice', ['duplicate'], [], audit),
    ).toBe(false);
    expect(await readSnapshot()).toEqual(before);
    expect(
      await runtime.publishExtraction(
        a,
        'invoice',
        ['late success'],
        [],
        audit,
      ),
    ).toBe(false);
    expect(await readSnapshot()).toEqual(before);
    expect(
      await attempts.completeFailure(
        a,
        new ExtractionError('OLD', 'late failure'),
      ),
    ).toBe(false);
    expect(await readSnapshot()).toEqual(before);
    const v2 = (await attempts.claimAttempt(two))!;
    await runtime.publishExtraction(
      v2,
      'invoice',
      ['Cover: Meridian'],
      [f],
      audit,
    );
    const inherited = await db.pool.query(
      'SELECT r.action,r.corrected_value,r.source_review_id,r.note FROM reviews r JOIN extracted_values f ON f.id=r.value_id WHERE f.version_id=$1',
      [two],
    );
    expect(inherited.rows).toEqual([
      {
        action: 'correct',
        corrected_value: 'Meridian LLC',
        source_review_id: expect.any(String),
        note: 'Verified vendor name',
      },
    ]);
  });
  it('exposes a provider delay over five minutes as a retryable failure', async () => {
    const id = await version(await addDocument(), 1);
    const lease = (await attempts.claimAttempt(id))!;
    await attempts.completeFailure(
      lease,
      new ExtractionError('PROVIDER_HTTP_429', 'Rate limited', true, 300_001),
    );
    const { rows } = await db.pool.query(
      'SELECT status, error_code FROM document_versions WHERE id=$1',
      [id],
    );
    expect(rows[0]).toEqual({
      status: 'failed',
      error_code: 'PROVIDER_HTTP_429',
    });
    expect(await attempts.claimAttempt(id)).toBeNull();
  });
  it('compares with the last successful extraction and keeps the original manual evidence across carries', async () => {
    const id = await addDocument();
    const field = {
      ...f,
      fieldKey: 'invoice_number',
      value: 'INV-7',
      quote: 'Invoice Number: INV-7',
    };
    async function extract(n: number, page: string, quote: string) {
      const versionId = await version(id, n);
      const lease = (await attempts.claimAttempt(versionId))!;
      await runtime.publishExtraction(
        lease,
        'invoice',
        [page],
        [{ ...field, quote }],
        audit,
      );
      return versionId;
    }
    async function decision(versionId: string) {
      const { rows } = await db.pool.query(
        `SELECT v.comparison_version_number AS base, r.action, r.source_review_id AS source
         FROM document_versions v JOIN extracted_values f ON f.version_id=v.id
         LEFT JOIN reviews r ON r.value_id=f.id WHERE v.id=$1`,
        [versionId],
      );
      return rows[0];
    }

    const first = await extract(1, field.quote, field.quote);
    const approval = await db.pool.query(
      `INSERT INTO reviews (value_id, action)
       SELECT id, 'approve' FROM extracted_values WHERE version_id=$1 RETURNING id`,
      [first],
    );
    const failed = await version(id, 2);
    await attempts.completeFailure(
      (await attempts.claimAttempt(failed))!,
      new ExtractionError('PDF_PARSE_FAILED', 'Unreadable PDF'),
    );
    const third = await extract(3, field.quote, field.value);
    expect(await decision(third)).toEqual({
      base: 1,
      action: 'approve',
      source: approval.rows[0].id,
    });
    // The shorter model quote survives, but the passage the human actually reviewed is gone.
    const fourth = await extract(4, 'Prior invoice: INV-7', field.value);
    expect(await decision(fourth)).toEqual({
      base: 3,
      action: null,
      source: null,
    });
    // The latest successful version has no review. Never resurrect the older approval.
    const fifth = await extract(5, field.quote, field.quote);
    expect(await decision(fifth)).toEqual({
      base: 4,
      action: null,
      source: null,
    });
  });
  it('exhausts three attempts and respects the greater of local and upstream delay', async () => {
    const id = await version(await addDocument(), 1);
    for (const ordinal of [1, 2, 3]) {
      const lease = (await attempts.claimAttempt(id))!;
      await attempts.completeFailure(
        lease,
        new ExtractionError(
          'RATE_LIMIT',
          'Busy',
          true,
          ordinal === 1 ? 17_000 : 0,
          audit,
        ),
      );
      const { rows } = await db.pool.query(
        'SELECT status,EXTRACT(EPOCH FROM next_attempt_at-clock_timestamp())::float AS delay FROM document_versions WHERE id=$1',
        [id],
      );
      expect(rows[0].status).toBe(ordinal === 3 ? 'failed' : 'queued');
      if (ordinal < 3) {
        expect(rows[0].delay).toBeGreaterThan(ordinal === 1 ? 16 : 9);
        expect(await attempts.claimAttempt(id)).toBeNull();
        await makeEligible(id);
      }
    }
    expect(await attempts.claimAttempt(id)).toBeNull();
  });
  it('processes a PDF with the real SDK transport, records its exchange and validates the fields', async () => {
    const id = await version(await addDocument(), 1);
    const bytes = await readFile(
      new URL('../../../fixtures/documents/invoice-001.pdf', import.meta.url),
    );
    await db.pool.query('UPDATE document_versions SET pdf=$2 WHERE id=$1', [
      id,
      bytes,
    ]);
    const lease = (await attempts.claimAttempt(id))!;
    const requests: string[] = [];
    const server = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      requests.push(Buffer.concat(chunks).toString());
      response.setHeader('Content-Type', 'application/json');
      response.end(
        JSON.stringify({
          id: 'controlled-test',
          object: 'response',
          status: 'completed',
          output: [
            {
              type: 'message',
              id: 'msg-test',
              status: 'completed',
              role: 'assistant',
              content: [
                {
                  type: 'output_text',
                  annotations: [],
                  text: JSON.stringify({
                    fields: [
                      {
                        fieldKey: 'total_amount',
                        value: '5230.29',
                        page: 1,
                        quote: 'Total Due: $5,230.29',
                        reason: null,
                      },
                    ],
                  }),
                },
              ],
            },
          ],
          usage: { input_tokens: 87, output_tokens: 33, total_tokens: 120 },
        }),
      );
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      vi.stubEnv('OPENAI_API_KEY', 'ephemeral-worker-test-key');
      vi.stubEnv(
        'OPENAI_BASE_URL',
        'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/v1',
      );
      await runtime.runAttempt(lease);
      expect(requests).toHaveLength(1);
      const { rows } = await db.pool.query(
        'SELECT v.status,v.pages,a.prompt,a.raw_response,a.input_tokens FROM document_versions v JOIN extraction_attempts a ON a.id=v.current_attempt_id WHERE v.id=$1',
        [id],
      );
      expect(rows[0]).toMatchObject({
        status: 'extracted',
        prompt: { model: 'gpt-5.4-mini-2026-03-17' },
        raw_response: { id: 'controlled-test' },
        input_tokens: 87,
      });
      expect(rows[0].pages[0]).toContain('Total Due: $5,230.29');
      const result = await db.pool.query(
        'SELECT field_key,value,gap_reason FROM extracted_values WHERE version_id=$1',
        [id],
      );
      expect(result.rows).toHaveLength(5);
      expect(
        result.rows.find((row) => row.field_key === 'total_amount'),
      ).toMatchObject({
        value: 523029,
      });
      expect(
        result.rows.filter((row) => row.value === null && row.gap_reason),
      ).toHaveLength(4);
    } finally {
      vi.unstubAllEnvs();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
  it.skipIf(!process.env.TEST_REDIS_URL)(
    'rebuilds a completely lost Redis queue from durable rows',
    async () => {
      const { reconcileQueue, QUEUE } = await import('../src/queue.ts');
      const addr = new URL(process.env.TEST_REDIS_URL!);
      const queue = new Queue<VersionJob>(QUEUE, {
        prefix: 'recovery-' + randomUUID(),
        connection: {
          host: addr.hostname,
          port: Number(addr.port) || 6379,
          db: Number(addr.pathname.slice(1)),
        },
      });
      try {
        const id = await version(await addDocument(), 1);
        await reconcileQueue(queue);
        const jobId = id + '-1-1';
        expect((await queue.getJob(jobId))?.data.versionId).toBe(id);
        // Remove only this test's randomly namespaced queue.
        await queue.obliterate({ force: true });
        expect(await queue.getJob(jobId)).toBeUndefined();
        await reconcileQueue(queue);
        expect((await queue.getJob(jobId))?.data.versionId).toBe(id);
      } finally {
        await queue.obliterate({ force: true });
        await queue.close();
      }
    },
  );
});
