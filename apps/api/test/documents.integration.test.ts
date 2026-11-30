import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { buildApp } from '../src/app.ts';
import { MAX_PDF_BYTES } from '../src/upload.ts';

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)('API with isolated PostgreSQL schema', () => {
  const schema = 'api_test_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Client({ connectionString: url });
  let app: Awaited<ReturnType<typeof buildApp>>;
  let db: pg.Pool;
  const originalUrl = process.env.DATABASE_URL;

  beforeAll(async () => {
    await admin.connect();
    await admin.query('CREATE SCHEMA ' + schema);
    const isolated = new URL(url!);
    isolated.searchParams.set(
      'options',
      '-c search_path=' + schema + ',public',
    );
    isolated.searchParams.set('application_name', schema);
    process.env.DATABASE_URL = isolated.toString();
    const { pool } = await import('@lomi/db/client');
    db = pool;
    const { runMigrations } = await import('@lomi/db/migrate');
    await runMigrations();
    await runMigrations();
    app = await (await import('../src/app.ts')).buildApp();
  });

  beforeEach(async () => {
    await db.query('DELETE FROM ' + schema + '.documents');
  });

  afterAll(async () => {
    await app?.close();
    await db?.end();
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
    await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
    await admin.end();
  });

  const pdf = Buffer.from('%PDF-1.7\nfile bytes');
  it('returns an empty list when the database contains no documents', async () => {
    const response = await app.inject('/documents');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it('returns the appropriate resource error when a document query finds no record', async () => {
    const base = '/documents/' + randomUUID();
    const cases = [
      [base, 'Document'],
      [base + '/progress', 'Document'],
      [base + '/versions/1', 'Version'],
    ] as const;
    for (const [path, resource] of cases) {
      const response = await app.inject(path);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({
        code: 'NOT_FOUND',
        message: resource + ' was not found.',
        requestId: expect.any(String),
      });
    }
  });

  it('accepts a multipart upload and a review assembled from the published OpenAPI contract', async () => {
    const { paths } = (await app.inject('/docs/json')).json();
    const uploadEndpoint = paths['/documents'].post;
    const schema =
      uploadEndpoint.requestBody.content['multipart/form-data'].schema;
    const form = new FormData();
    for (const name of schema.required) {
      const property = schema.properties[name];
      if (property.format === 'binary')
        form.set(
          name,
          new Blob([pdf], { type: 'application/pdf' }),
          'contract.pdf',
        );
      else form.set(name, property.enum[0]);
    }
    const request = new Request('http://test.local/documents', {
      method: 'POST',
      body: form,
    });
    const accepted = await app.inject({
      method: 'POST',
      url: '/documents',
      headers: { 'content-type': request.headers.get('content-type')! },
      payload: Buffer.from(await request.arrayBuffer()),
    });
    expect(accepted.statusCode).toBe(202);
    const { documentId } = accepted.json();
    const detailUrl = '/documents/{id}'.replace('{id}', documentId);
    expect((await app.inject(detailUrl)).json()).toMatchObject({
      id: documentId,
      status: 'queued',
    });
    // The provider is independent of the HTTP contract. Publish a gap for this reviewer.
    const gap = await db.query<{ id: string }>(
      `WITH ready AS (
      UPDATE document_versions SET status='extracted' WHERE document_id=$1 RETURNING id)
      INSERT INTO extracted_values(version_id,field_key,field_type,gap_reason)
      SELECT id,'invoice_number','string','Absent' FROM ready RETURNING id`,
      [documentId],
    );
    const path = '/values/{id}/review';
    const variants =
      paths[path].post.requestBody.content['application/json'].schema.oneOf;
    const action = variants
      .map(
        (variant: { properties: { action: { enum: string[] } } }) =>
          variant.properties.action.enum[0],
      )
      .find((value: string) => value === 'confirm_absence');
    const reviewed = await app.inject({
      method: 'POST',
      url: path.replace('{id}', gap.rows[0].id),
      payload: { action },
    });
    expect(reviewed.statusCode).toBe(200);
    expect(reviewed.json()).toMatchObject({
      action: 'confirm_absence',
      effectiveValue: null,
    });
  });

  async function upload(
    route: string,
    bytes: Buffer,
    type?: string,
    mediaType = 'application/pdf',
  ) {
    const form = new FormData();
    form.set(
      'file',
      new Blob([new Uint8Array(bytes)], { type: mediaType }),
      'sample.pdf',
    );
    if (type !== undefined) form.set('type', type);
    const blob = new Request('http://test.local', {
      method: 'POST',
      body: form,
    });
    return app.inject({
      url: route,
      method: 'POST',
      headers: { 'content-type': blob.headers.get('content-type')! },
      payload: Buffer.from(await blob.arrayBuffer()),
    });
  }

  it('exposes a committed PDF immediately and sequences concurrent uploads under one document', async () => {
    const res = await upload('/documents', pdf, 'invoice');
    expect(res.statusCode, res.body).toBe(202);
    const { documentId } = res.json();
    expect(res.json()).toEqual({ documentId, version: 1, status: 'queued' });
    const { rows } = await db.query(
      'SELECT pdf FROM document_versions WHERE document_id=$1',
      [documentId],
    );
    expect(rows[0].pdf).toEqual(pdf);
    const versions = await Promise.all([
      upload('/documents/' + documentId + '/versions', pdf),
      upload('/documents/' + documentId + '/versions', pdf),
    ]);
    expect(versions.map((r) => r.json().version).sort()).toEqual([2, 3]);
    expect((await app.inject('/documents/' + documentId)).json()).toMatchObject(
      {
        title: 'sample.pdf',
        version: 3,
        versions: [3, 2, 1],
        fields: [],
      },
    );
    expect(
      (await app.inject('/documents/' + documentId + '/versions/1')).json()
        .version,
    ).toBe(1);
    expect(
      (await app.inject('/documents/' + documentId + '/progress')).json(),
    ).toMatchObject({
      pending: 0,
      approved: 0,
      corrected: 0,
      carriedOver: 0,
      version: 3,
    });
  });

  it('enforces limits on the file bytes and rolls back invalid uploads', async () => {
    const atLimit = Buffer.alloc(MAX_PDF_BYTES);
    pdf.copy(atLimit);
    const count = async () =>
      Number((await db.query('SELECT count(*) AS n FROM documents')).rows[0].n);
    const n = await count();
    expect((await upload('/documents', pdf, 'unknown')).statusCode).toBe(400);
    expect(
      (await upload('/documents', pdf, 'invoice', 'text/plain')).statusCode,
    ).toBe(415);
    expect(
      (await upload('/documents', Buffer.from('wrong'), 'invoice')).statusCode,
    ).toBe(415);
    expect(
      (
        await upload(
          '/documents',
          Buffer.concat([atLimit, Buffer.alloc(1)]),
          'invoice',
        )
      ).statusCode,
    ).toBe(413);
    expect(await count()).toBe(n);
    expect((await upload('/documents', atLimit, 'invoice')).statusCode).toBe(
      202,
    );
    expect(
      (await upload('/documents', pdf, 'lease', 'application/octet-stream'))
        .statusCode,
    ).toBe(202);
    expect((await upload('/documents/unknown/versions', pdf)).statusCode).toBe(
      404,
    );
  });

  it('keeps corrections beside extracted values, counts each decision once, and preserves historical review', async () => {
    const { documentId } = (
      await upload('/documents', pdf, 'market_report')
    ).json();
    const versionId = (
      await db.query(
        "UPDATE document_versions SET status='extracted', pages=ARRAY['42 percent'] WHERE document_id=$1 RETURNING id",
        [documentId],
      )
    ).rows[0].id;
    const insert = await db.query(
      `INSERT INTO extracted_values (version_id,field_key,field_type,value,page,quote,gap_reason) VALUES
      ($1,'vacancy_rate','percent','42'::jsonb,1,'42 percent',null),
      ($1,'median_household_income','money',null,null,null,'Absent') RETURNING id,field_key`,
      [versionId],
    );
    const field = insert.rows.find((r) => r.field_key === 'vacancy_rate').id;
    const gap = insert.rows.find(
      (r) => r.field_key === 'median_household_income',
    ).id;
    const review = (f: string, input: object) =>
      app.inject({
        method: 'POST',
        url: '/values/' + f + '/review',
        payload: input,
      });
    expect(
      (await review(field, { action: 'confirm_absence' })).statusCode,
    ).toBe(400);
    expect(
      (await review(field, { action: 'correct', value: 'wrong' })).statusCode,
    ).toBe(400);
    expect((await review(gap, { action: 'approve' })).statusCode).toBe(400);
    expect(
      (await review(gap, { action: 'confirm_absence' })).json().effectiveValue,
    ).toBe(null);
    for (let i = 0; i < 2; i++)
      expect(
        (
          await review(field, { action: 'correct', value: 0, note: 'Check' })
        ).json(),
      ).toMatchObject({
        effectiveValue: 0,
        note: 'Check',
      });
    expect(
      (await app.inject('/documents/' + documentId + '/progress')).json(),
    ).toMatchObject({
      pending: 0,
      approved: 1,
      corrected: 1,
      carriedOver: 0,
    });
    const v2 = await upload('/documents/' + documentId + '/versions', pdf);
    expect(v2.statusCode).toBe(202);
    const stale = await review(field, { action: 'approve' });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      code: 'VERSION_NOT_CURRENT',
      currentVersion: 2,
    });
    const old = (
      await app.inject('/documents/' + documentId + '/versions/1')
    ).json();
    expect(
      old.fields.find((f: { id: string }) => f.id === field),
    ).toMatchObject({
      fieldType: 'percent',
      value: 42,
      effectiveValue: 0,
      quote: '42 percent',
      page: 1,
    });
    expect(old.fields.find((f: { id: string }) => f.id === gap)).toMatchObject({
      fieldType: 'money',
      value: null,
    });

    const newVersion = (
      await db.query(
        "UPDATE document_versions SET status='extracted',comparison_version_number=1,pages=ARRAY['42 percent'] WHERE document_id=$1 AND version_number=2 RETURNING id",
        [documentId],
      )
    ).rows[0].id;
    await db.query(
      `WITH new_field AS (
      INSERT INTO extracted_values(version_id,field_key,field_type,value,page,quote) VALUES($1,'vacancy_rate','percent','42',1,'42 percent') RETURNING id
    ) INSERT INTO reviews(value_id,action,corrected_value,note,source_review_id)
      SELECT new_field.id,r.action,r.corrected_value,r.note,r.id FROM new_field JOIN reviews r ON r.value_id=$2`,
      [newVersion, field],
    );
    const latest = (await app.inject('/documents/' + documentId)).json();
    expect(latest.fields[0]).toMatchObject({
      fieldType: 'percent',
      effectiveValue: 0,
      previous: {
        fieldType: 'percent',
        value: 42,
        review: { action: 'correct', effectiveValue: 0 },
      },
    });
    expect(
      (await app.inject('/documents/' + documentId + '/progress')).json(),
    ).toMatchObject({
      corrected: 0,
      carriedOver: 1,
    });
    const summary = (await app.inject('/documents'))
      .json()
      .find((d: { id: string }) => d.id === documentId);
    expect(summary).toMatchObject({ version: 2, progress: { carriedOver: 1 } });

    await db.query(
      `INSERT INTO extracted_values (version_id,field_key,field_type,value,page,quote)
       VALUES ($1,'median_household_income','number','0',1,'0')`,
      [newVersion],
    );
    const current = (await app.inject('/documents/' + documentId)).json();
    expect(
      current.fields.find(
        (f: { fieldKey: string }) => f.fieldKey === 'median_household_income',
      ),
    ).toMatchObject({
      fieldType: 'number',
      value: 0,
      previous: { fieldType: 'money', value: null },
    });
  });

  it('reopens the last successful review after a failed upload and keeps the comparison used at publication', async () => {
    const { documentId } = (await upload('/documents', pdf, 'invoice')).json();
    const path = '/documents/' + documentId;
    const publishField = async (
      version: number,
      comparison: number | null,
      value: string,
    ) => {
      const result = await db.query<{ id: string }>(
        `WITH ready AS (
          UPDATE document_versions SET status='extracted',comparison_version_number=$3
          WHERE document_id=$1 AND version_number=$2 RETURNING id
        ) INSERT INTO extracted_values(version_id,field_key,field_type,value,page,quote)
          SELECT id,'invoice_number','string',to_jsonb($4::text),1,$4 FROM ready RETURNING id`,
        [documentId, version, comparison, value],
      );
      return result.rows[0].id;
    };
    const first = await publishField(1, null, 'INV-1');
    await upload(path + '/versions', pdf);
    await db.query(
      "UPDATE document_versions SET status='failed' WHERE document_id=$1 AND version_number=2",
      [documentId],
    );
    for (const route of [path, path + '/versions/1'])
      expect((await app.inject(route)).json().reviewableVersion).toBe(1);
    const approveFirst = () =>
      app.inject({
        method: 'POST',
        url: '/values/' + first + '/review',
        payload: { action: 'approve' },
      });
    expect((await approveFirst()).statusCode).toBe(200);
    await upload(path + '/versions', pdf);
    expect(
      (await app.inject(path + '/versions/1')).json().reviewableVersion,
    ).toBeNull();
    expect((await approveFirst()).statusCode).toBe(409);
    await publishField(3, 1, 'INV-3');
    const expectComparison = async () => {
      const detail = (await app.inject(path)).json();
      expect(detail.reviewableVersion).toBe(3);
      expect(detail.fields[0].previous).toMatchObject({
        version: 1,
        value: 'INV-1',
        quote: 'INV-1',
        page: 1,
        review: { action: 'approve' },
      });
    };
    await expectComparison();
    expect(
      (await app.inject({ method: 'POST', url: path + '/versions/2/retry' }))
        .statusCode,
    ).toBe(202);
    await publishField(2, 1, 'INV-2');
    await expectComparison();
    expect((await approveFirst()).statusCode).toBe(409);
  });

  it.each([
    ['upload', 'version-first'],
    ['upload', 'review-first'],
    ['retry', 'version-first'],
    ['retry', 'review-first'],
  ])('serializes review and version %s (%s)', async (operation, order) => {
    const { documentId } = (await upload('/documents', pdf, 'invoice')).json();
    const field = await db.query<{ id: string }>(
      `
      WITH ready AS (
        UPDATE document_versions SET pages=ARRAY['total 10'],status='extracted' WHERE document_id=$1 RETURNING id
      ) INSERT INTO extracted_values(version_id,field_key,field_type,value,page,quote)
        SELECT id,'total_amount','money','1000',1,'total 10' FROM ready RETURNING id`,
      [documentId],
    );
    const fieldId = field.rows[0]!.id;
    const held = await db.connect();
    const versionsPath = '/documents/' + documentId + '/versions';
    if (operation === 'retry') {
      await upload(versionsPath, pdf);
      await db.query(
        "UPDATE document_versions SET status='failed' WHERE document_id=$1 AND version_number=2",
        [documentId],
      );
    }
    const startVersion = async () =>
      operation === 'retry'
        ? app.inject({ method: 'POST', url: versionsPath + '/2/retry' })
        : upload(versionsPath, pdf);
    const startReview = async () =>
      app.inject({
        method: 'POST',
        url: '/values/' + fieldId + '/review',
        payload: { action: 'approve' },
      });
    async function waitForQueue(size: number) {
      await expect
        .poll(
          async () =>
            Number(
              (
                await admin.query(
                  "SELECT count(*) AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'",
                  [schema],
                )
              ).rows[0].n,
            ),
          { timeout: 3000 },
        )
        .toBe(size);
    }
    await held.query('BEGIN');
    try {
      await held.query('SELECT id FROM documents WHERE id=$1 FOR UPDATE', [
        documentId,
      ]);
      const first = order === 'version-first' ? startVersion() : startReview();
      await waitForQueue(1);
      const second = order === 'version-first' ? startReview() : startVersion();
      await waitForQueue(2);
      await held.query('COMMIT');
      const results = await Promise.all([first, second]);
      expect(results.map((r) => r.statusCode)).toEqual(
        order === 'version-first' ? [202, 409] : [200, 202],
      );
      const previous = await db.query(
        'SELECT action FROM reviews WHERE value_id=$1',
        [fieldId],
      );
      expect(previous.rows).toEqual(
        order === 'version-first' ? [] : [{ action: 'approve' }],
      );
    } finally {
      await held.query('ROLLBACK');
      held.release();
    }
  });

  it('accepts exactly one retry for the failed version and preserves its original PDF', async () => {
    const { documentId } = (await upload('/documents', pdf, 'lease')).json();
    await db.query(
      "UPDATE document_versions SET status='failed',attempts_used=3,error_code='PARSE_ERROR',error_message='Failed to parse' WHERE document_id=$1",
      [documentId],
    );
    const retry = () =>
      app.inject({
        method: 'POST',
        url: '/documents/' + documentId + '/versions/1/retry',
      });
    const replies = await Promise.all([retry(), retry()]);
    expect(replies.map((r) => r.statusCode).sort()).toEqual([202, 409]);
    expect(
      (
        await db.query(
          'SELECT cycle,attempts_used,status,error_code,pdf FROM document_versions WHERE document_id=$1',
          [documentId],
        )
      ).rows[0],
    ).toEqual({
      cycle: 2,
      attempts_used: 0,
      status: 'queued',
      error_code: null,
      pdf,
    });
  });
});
