import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { expect, it } from 'vitest';
import { runMigrations } from '@lomi/db/migrate';
import { MODEL, PROMPT_VERSION } from '../src/openai.ts';
import { publishRecordings } from '../src/recording.ts';
import { seedDocuments } from '../src/seed.ts';

// A one-page PDF containing only this test's invented text.
function pdfPage(text: string) {
  const stream = `BT /F1 12 Tf 40 500 Td (${text}) Tj ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n`;
  for (const offset of offsets)
    pdf += String(offset).padStart(10, '0') + ' 00000 n \n';
  return Buffer.from(
    pdf + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
}

async function makeFixtures(root: string) {
  const samples = [
    {
      id: 'test-invoice',
      type: 'invoice',
      key: 'vendor_name',
      text: 'Amber Test Supplies',
    },
    {
      id: 'test-lease',
      type: 'lease',
      key: 'tenant_name',
      text: 'Morgan Example',
    },
    {
      id: 'test-report',
      type: 'market_report',
      key: 'market_area',
      text: 'Example Bay',
    },
  ];
  const docs = samples.map(({ id, type }) => ({
    id,
    type,
    title: id,
    versions: [{ version: 1, file: id + '.pdf' }],
  }));
  docs[0].versions.push({ version: 2, file: 'revision-outside-seed.pdf' });
  await writeFile(join(root, 'documents.json'), JSON.stringify(docs));
  const captures = await Promise.all(
    samples.map(async ({ id, key, text }) => {
      const pdf = pdfPage(text);
      await writeFile(join(root, id + '.pdf'), pdf);
      const fields = [
        { fieldKey: key, value: text, page: 1, quote: text, reason: null },
      ];
      return {
        pdf,
        data: {
          documentId: id,
          version: 1,
          capturedAt: '2025-01-01T00:00:00Z',
          model: MODEL,
          promptVersion: PROMPT_VERSION,
          durationMs: 12,
          request: { model: MODEL },
          response: {
            model: MODEL,
            status: 'completed',
            id: 'synthetic-' + id,
            usage: { input_tokens: 3, output_tokens: 7 },
            output: [
              {
                type: 'message',
                content: [
                  { type: 'output_text', text: JSON.stringify({ fields }) },
                ],
              },
            ],
          },
        },
      };
    }),
  );
  await publishRecordings(captures, root);
}

const postgres = process.env.TEST_DATABASE_URL;

it.skipIf(!postgres)(
  'verifies recorded v1 fixtures and preserves field IDs, audit, reviews and progress on reseed',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'lomi-seed-'));
    const schema = 'seed_test_' + randomUUID().replaceAll('-', '');
    const admin = new pg.Client({ connectionString: postgres });
    const url = new URL(postgres!);
    url.searchParams.set('options', '-c search_path=' + schema);
    const db = new pg.Pool({ connectionString: url.toString() });
    await admin.connect();
    try {
      await admin.query('CREATE SCHEMA ' + schema);
      await runMigrations(db);
      await makeFixtures(root);
      const index = join(root, 'recordings/manifest.json');
      const valid = await readFile(index, 'utf8');
      const damaged = JSON.parse(valid);
      damaged['test-report.v1'].pdf = '0'.repeat(64);
      await writeFile(index, JSON.stringify(damaged));
      await expect(seedDocuments(root, db)).rejects.toThrow(
        'Recording/PDF mismatch',
      );
      expect((await db.query('SELECT id FROM documents')).rows).toEqual([]);
      await writeFile(index, valid);

      expect(await seedDocuments(root, db)).toBe('recorded');
      const versions = () =>
        db
          .query(
            `SELECT v.document_id, v.id, v.version_number, v.status, a.id AS attempt_id,
      a.source, a.raw_response->>'id' AS response_id, a.duration_ms, a.input_tokens, a.output_tokens
      FROM document_versions v JOIN extraction_attempts a ON a.id=v.current_attempt_id ORDER BY v.document_id`,
          )
          .then((r) => r.rows);
      const fields = () =>
        db
          .query(
            'SELECT id,field_key,value,page,quote,gap_reason FROM extracted_values ORDER BY id',
          )
          .then((r) => r.rows);
      const progress = () =>
        db
          .query('SELECT * FROM version_review_progress ORDER BY version_id')
          .then((r) => r.rows);
      const originals = await versions();
      expect(originals.map((v) => v.document_id)).toEqual([
        'test-invoice',
        'test-lease',
        'test-report',
      ]);
      for (const row of originals) {
        expect(row).toMatchObject({
          version_number: 1,
          status: 'extracted',
          source: 'recorded',
          response_id: 'synthetic-' + row.document_id,
          duration_ms: 12,
          input_tokens: 3,
          output_tokens: 7,
        });
      }
      const firstFields = await fields();
      expect(firstFields).toHaveLength(16);
      expect(firstFields.filter((f) => f.value !== null)).toHaveLength(3);
      const vendor = firstFields.find((f) => f.field_key === 'vendor_name')!;
      expect(vendor).toMatchObject({
        value: 'Amber Test Supplies',
        page: 1,
        quote: 'Amber Test Supplies',
        gap_reason: null,
      });
      expect((await progress()).map((p) => p.pending).sort()).toEqual([
        5, 5, 6,
      ]);
      const review = (
        await db.query(
          "INSERT INTO reviews(value_id,action,corrected_value,note) VALUES($1,'correct',$2::jsonb,$3) RETURNING *",
          [
            vendor.id,
            JSON.stringify('Amber Test Supplies Ltd.'),
            'Verified by reviewer',
          ],
        )
      ).rows[0];
      const updated = await progress();
      expect(
        updated.find((p) => p.version_id === originals[0].id),
      ).toMatchObject({
        pending: 4,
        corrected: 1,
      });
      await seedDocuments(root, db);
      expect(await versions()).toEqual(originals);
      expect(await fields()).toEqual(firstFields);
      expect(await progress()).toEqual(updated);
      expect((await db.query('SELECT * FROM reviews')).rows).toEqual([review]);
      expect(
        (await db.query('SELECT id FROM extraction_attempts')).rowCount,
      ).toBe(3);
    } finally {
      await db.end();
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      await admin.end();
      await rm(root, { recursive: true, force: true });
    }
  },
);
