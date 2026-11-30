import Fastify from 'fastify';
import pg from 'pg';
import { sql } from 'drizzle-orm';
import { createDatabase } from '@lomi/db/client';
import { sanitizeDatabaseError } from '@lomi/db/errors';
import { describe, expect, it, beforeAll, afterAll, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { createApiServices } from '../src/composition.ts';
import { registerErrorHandlers } from '../src/errors.ts';
import { registerI18n } from '../src/plugins/i18n.ts';

describe('published API contract', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  beforeAll(async () => {
    app = await buildApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('serves Swagger UI and the real multipart and review shapes', async () => {
    expect((await app.inject('/docs/')).statusCode).toBe(200);
    const response = await app.inject('/docs/json');
    expect(response.statusCode).toBe(200);
    const { paths } = response.json();
    expect(
      paths['/documents'].post.requestBody.content['multipart/form-data']
        .schema,
    ).toMatchObject({
      type: 'object',
      required: ['type', 'file'],
      properties: { file: { type: 'string', format: 'binary' } },
    });
    for (const [route, method] of [
      ['/documents', 'get'],
      ['/documents/{id}', 'get'],
      ['/documents/{id}/versions/{version}', 'get'],
      ['/documents/{id}/progress', 'get'],
      ['/documents/{id}/versions', 'post'],
      ['/documents/{id}/versions/{version}/retry', 'post'],
      ['/values/{id}/review', 'post'],
    ] as const)
      expect(paths[route][method]).toBeDefined();
    expect(paths['/values/{id}/review'].post.responses['409']).toBeDefined();
  });

  it('rejects invalid requests before a SQL query is needed', async () => {
    for (const [method, url, payload, status] of [
      ['POST', '/documents', {}, 415],
      ['GET', '/documents/example/versions/0', undefined, 400],
      ['POST', '/values/not-a-uuid/review', { action: 'approve' }, 400],
      ['GET', '/missing', undefined, 404],
    ] as const) {
      const reply = await app.inject({ method, url, payload });
      expect(reply.statusCode).toBe(status);
      expect(reply.json()).toMatchObject({
        code: expect.any(String),
        message: expect.any(String),
        requestId: expect.any(String),
      });
    }
  });

  it('preserves a version conflict from a separately loaded service', async () => {
    const conflict = Object.assign(new Error('Internal diagnostic'), {
      name: 'ApplicationError',
      code: 'VERSION_NOT_CURRENT',
      currentVersion: 2,
    });
    const api = await buildApp({
      ...createApiServices(),
      reviews: { reviewValue: vi.fn().mockRejectedValue(conflict) },
    });
    try {
      const reply = await api.inject({
        method: 'POST',
        url: '/values/1f315586-a30f-4b55-a18c-05686cf31f6b/review',
        payload: { action: 'approve' },
      });
      expect(reply.statusCode).toBe(409);
      expect(reply.json()).toEqual({
        code: conflict.code,
        message:
          'This version is read-only because a newer version was uploaded.',
        currentVersion: 2,
        requestId: expect.any(String),
      });
    } finally {
      await api.close();
    }
  });

  it('keeps failed SQL and bound document data out of HTTP error logs', async () => {
    const logs: string[] = [];
    const api = Fastify({
      logger: { stream: { write: (line) => logs.push(line) } },
    });
    const pool = new pg.Pool();
    const db = createDatabase(pool);
    const diagnostic = Object.assign(new Error('private driver detail'), {
      code: '22P02',
    });
    vi.spyOn(pool, 'query').mockRejectedValue(diagnostic);
    await registerI18n(api);
    registerErrorHandlers(api, sanitizeDatabaseError);
    api.get('/test-failure', () =>
      db.execute(sql`select ${'private document value'}::integer`),
    );
    try {
      const reply = await api.inject('/test-failure');
      expect(reply.statusCode).toBe(500);
      const log = logs.join('');
      expect(log).toContain('SQLSTATE 22P02');
      expect(log).not.toMatch(
        /private driver detail|private document value|select \$1::integer/,
      );
      expect(reply.json()).toMatchObject({ code: 'INTERNAL_ERROR' });
    } finally {
      await api.close();
      await pool.end();
    }
  });
});
