import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { startTestStack, waitFor } from '../support/stack.ts';
import type { DocumentDetail } from '@lomi/contracts/document-detail';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok)
    throw new Error(`${response.status} ${url}: ${await response.text()}`);
  return response.json() as Promise<T>;
}

it.skipIf(process.env.RUN_RECOVERY !== '1')(
  'recovers two ordered versions after losing an active worker and the Redis queue',
  async () => {
    const stack = await startTestStack();
    let api = stack.api;
    const detail = (path: string) => request<DocumentDetail>(api + path);
    const upload = async (path: string, filename: string, first = false) => {
      const bytes = await readFile('fixtures/documents/' + filename);
      const form = new FormData();
      form.set(
        'file',
        new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
        filename,
      );
      if (first) form.set('type', 'invoice');
      return request<{ documentId: string; version: number; status: string }>(
        stack.api + path,
        {
          method: 'POST',
          body: form,
        },
      );
    };
    try {
      const seeded = await detail('/documents/doc-invoice-001');
      const vendor = seeded.fields.find(
        (field) => field.fieldKey === 'vendor_name',
      )!;
      const decision = {
        action: 'correct',
        value: 'Meridian Supplies',
        note: 'Confirmed by reviewer',
      };
      await request(stack.api + '/values/' + vendor.id + '/review', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(decision),
      });
      const before = await detail('/documents/doc-invoice-001');
      const versionId = (
        await stack.compose(
          'exec',
          '-T',
          'postgres',
          'psql',
          '-U',
          'lomi',
          '-d',
          'lomi',
          '-Atc',
          "SELECT id FROM document_versions WHERE document_id='doc-invoice-001' AND version_number=1",
        )
      ).trim();
      const providerCalls = async () =>
        (await request<{ calls: number }>(stack.provider + '/control')).calls;
      const callsBeforeRedelivery = await providerCalls();
      // Deliver a second job for a version whose fields and correction are already committed.
      await stack.compose(
        'exec',
        '-T',
        '-w',
        '/app/apps/worker',
        'worker',
        'node',
        '--input-type=module',
        '-e',
        `
        import { Queue, QueueEvents } from 'bullmq'
        const connection = { host: 'redis', port: 6379 }
        const queue = new Queue('document-extraction', { connection })
        const events = new QueueEvents(queue.name, { connection })
        try {
          await events.waitUntilReady()
          const job = await queue.add('extract-version', { versionId: process.argv[1] })
          await job.waitUntilFinished(events, 10000)
        } finally {
          await events.close()
          await queue.close()
        }
      `,
        versionId,
      );
      expect(await detail('/documents/doc-invoice-001')).toEqual(before);
      expect(await providerCalls()).toBe(callsBeforeRedelivery);

      await request(stack.provider + '/control/pause', { method: 'POST' });
      const v1 = await upload('/documents', 'invoice-001.pdf', true);
      expect(v1.status).toBe('queued');
      expect(v1.documentId).toMatch(/^[0-9a-f-]{36}$/);
      const path = '/documents/' + v1.documentId;
      await waitFor(
        async () =>
          (await request<{ waiting: number }>(stack.provider + '/control'))
            .waiting === 1,
      );
      expect((await detail(path)).status).toBe('extracting');
      const v2 = await upload(path + '/versions', 'invoice-001.v2.pdf');
      expect(v2).toMatchObject({ version: 2, status: 'queued' });

      // stop --timeout 0 interrupts a claimed job and suppresses automatic container restart.
      await stack.compose('stop', '--timeout', '0', 'worker');
      expect(
        (
          await stack.compose('exec', '-T', 'redis', 'redis-cli', 'FLUSHALL')
        ).trim(),
      ).toBe('OK');
      await request(stack.provider + '/control/resume', { method: 'POST' });
      await stack.compose('restart', 'postgres', 'redis', 'api', 'worker');
      // Docker may assign a new ephemeral host port when it restarts the API container.
      api = 'http://' + (await stack.compose('port', 'api', '3001')).trim();
      await waitFor(
        async () => (await detail(path)).status === 'extracted',
        150_000,
      );

      const versions = await Promise.all(
        [1, 2].map((number) => detail(path + '/versions/' + number)),
      );
      for (const version of versions) {
        expect(version.status).toBe('extracted');
        expect(version.fields).toHaveLength(5);
        expect(
          new Set(version.fields.map((field) => field.fieldKey)).size,
        ).toBe(5);
      }
      expect(
        versions.map(
          (v) => v.fields.find((f) => f.fieldKey === 'total_amount')?.value,
        ),
      ).toEqual([523029, 612645]);
      expect(await detail('/documents/doc-invoice-001')).toEqual(before);

      // Use the disposable project's own DB to verify ordered execution and durable attempt history.
      const sql = `SELECT json_agg(json_build_object('version',v.version_number,'status',a.status,
        'start',a.created_at,'finish',a.finished_at) ORDER BY v.version_number,a.ordinal)::text
        FROM extraction_attempts a JOIN document_versions v ON v.id=a.version_id
        WHERE v.document_id='${v1.documentId}'`;
      const attempts = JSON.parse(
        await stack.compose(
          'exec',
          '-T',
          'postgres',
          'psql',
          '-U',
          'lomi',
          '-d',
          'lomi',
          '-Atc',
          sql,
        ),
      ) as Array<{
        version: number;
        status: string;
        start: string;
        finish: string;
      }>;
      expect(attempts.map((a) => [a.version, a.status])).toEqual([
        [1, 'expired'],
        [1, 'succeeded'],
        [2, 'succeeded'],
      ]);
      expect(Date.parse(attempts[2]!.start)).toBeGreaterThanOrEqual(
        Date.parse(attempts[1]!.finish),
      );
    } finally {
      await stack.close();
    }
  },
  420_000,
);
