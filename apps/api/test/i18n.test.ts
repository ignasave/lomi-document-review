import { setImmediate } from 'node:timers/promises';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { DocumentDetail } from '@lomi/contracts/document-detail';
import { buildApp } from '../src/app.ts';
import { ApplicationError } from '../src/application/errors.ts';
import { presentDocumentDetail } from '../src/presenters/document-detail.ts';
import { registerErrorHandlers } from '../src/errors.ts';
import { en } from '../src/locales/en.ts';
import { registerI18n } from '../src/plugins/i18n.ts';

describe('API language selection', () => {
  it('returns the English upload message and language headers for unsupported preferences', async () => {
    const app = await buildApp();
    try {
      for (const preferred of [
        undefined,
        'es-AR',
        'fr;q=1, en-GB;q=0.6',
        '*',
      ]) {
        const reply = await app.inject({
          method: 'POST',
          url: '/documents',
          payload: {},
          headers: preferred ? { 'accept-language': preferred } : {},
        });
        expect(reply.statusCode).toBe(415);
        expect(reply.headers['content-language']).toBe('en');
        expect(reply.headers.vary).toContain('Accept-Language');
        expect(reply.json()).toEqual({
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Upload a PDF as multipart/form-data.',
          requestId: expect.any(String),
        });
      }
    } finally {
      await app.close();
    }
  });

  it('uses quality weights and keeps simultaneous request translators independent', async () => {
    const api = Fastify();
    // A second catalog is installed only on this test server.
    await registerI18n(api, {
      en: { translation: en },
      fr: { translation: { ...en, invalidReview: 'Décision invalide.' } },
    });
    registerErrorHandlers(api, (error) => error);
    api.get('/review', async () => {
      await setImmediate();
      throw new ApplicationError('INVALID_REVIEW');
    });
    try {
      const replies = await Promise.all(
        ['en;q=0.4, fr-CA;q=0.9', 'fr;q=0, en;q=1'].map((preferred) =>
          api.inject({
            url: '/review',
            headers: { 'accept-language': preferred },
          }),
        ),
      );
      expect(replies.map((reply) => reply.headers['content-language'])).toEqual(
        ['fr', 'en'],
      );
      expect(replies.map((reply) => reply.json().message)).toEqual([
        'Décision invalide.',
        en.invalidReview,
      ]);
      for (const reply of replies) {
        expect(reply.statusCode).toBe(400);
        expect(reply.json().code).toBe('INVALID_REVIEW');
      }
    } finally {
      await api.close();
    }
  });
});

it('translates known saved diagnostics and preserves document content and unknown messages', () => {
  const detail: DocumentDetail = {
    id: 'id',
    type: 'invoice',
    title: 'Source title',
    status: 'failed',
    version: 1,
    reviewableVersion: null,
    extractionSource: null,
    versions: [1],
    retryable: true,
    pages: ['The source page.'],
    error: { code: 'MODEL_OUTPUT_INVALID', message: en.modelOutputMissing },
    fields: [
      {
        id: 'field',
        fieldKey: 'amount',
        fieldType: 'money',
        value: null,
        effectiveValue: null,
        page: null,
        quote: null,
        gapReason: en.quoteMissing,
        review: null,
        previous: null,
      },
    ],
  };
  const translated = presentDocumentDetail(detail, (key) => key);
  expect(translated.error).toEqual({
    code: 'MODEL_OUTPUT_INVALID',
    message: 'modelOutputMissing',
  });
  expect(translated.fields[0].gapReason).toBe('quoteMissing');

  const legacy = {
    ...detail,
    error: { code: 'PARSE_ERROR', message: 'Failed to parse' },
    fields: [{ ...detail.fields[0], gapReason: 'No tax line on page two.' }],
  };
  expect(presentDocumentDetail(legacy, (key) => key)).toEqual(legacy);
});
