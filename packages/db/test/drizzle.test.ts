import { randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { expect, it } from 'vitest';
import { createDatabase } from '../src/client.ts';
import { runMigrations } from '../src/migrate.ts';
import { documentVersions, extractedValues, reviews } from '../src/schema.ts';

it.skipIf(!process.env.TEST_DATABASE_URL)(
  'reads existing PDFs and reviews after the Drizzle baseline and preserves JSON scalar types on writes',
  async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    const schema = 'upgrade_' + randomUUID().replaceAll('-', '');
    const admin = new pg.Pool({ connectionString: url.toString() });
    url.searchParams.set('options', '-c search_path=' + schema);
    const pool = new pg.Pool({ connectionString: url.toString() });
    const directory = await mkdtemp(join(tmpdir(), 'lomi-pre-drizzle-'));
    const pdf = Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 0xff]);
    try {
      await admin.query('CREATE SCHEMA ' + schema);
      for (const name of [
        '001_documents.sql',
        '002_extractions.sql',
        '003_review_progress.sql',
      ]) {
        await copyFile(
          new URL('../migrations/' + name, import.meta.url),
          join(directory, name),
        );
      }
      await runMigrations(pool, directory);
      await pool.query(
        "INSERT INTO documents (id, title, type) VALUES ('legacy', 'Invoice', 'invoice')",
      );
      const versionId = randomUUID();
      const fieldId = randomUUID();
      await pool.query(
        'INSERT INTO document_versions (id, document_id, version_number, pdf) VALUES ($1, $2, 1, $3)',
        [versionId, 'legacy', pdf],
      );
      await pool.query(
        `INSERT INTO extracted_values (id, version_id, field_key, field_type, value, page, quote)
         VALUES ($1, $2, 'invoice_number', 'string', '"123"'::jsonb, 1, '123')`,
        [fieldId, versionId],
      );
      await pool.query(
        `INSERT INTO reviews (value_id, action, corrected_value) VALUES ($1, 'correct', '"null"'::jsonb)`,
        [fieldId],
      );

      await runMigrations(pool);
      const db = createDatabase(pool);
      const [row] = await db
        .select({
          pdf: documentVersions.pdf,
          value: extractedValues.value,
          correction: reviews.correctedValue,
        })
        .from(documentVersions)
        .innerJoin(
          extractedValues,
          eq(extractedValues.versionId, documentVersions.id),
        )
        .innerJoin(reviews, eq(reviews.valueId, extractedValues.id))
        .where(eq(documentVersions.id, versionId));
      expect(row).toEqual({ pdf, value: '123', correction: 'null' });

      await db
        .update(reviews)
        .set({ correctedValue: 'true' })
        .where(eq(reviews.valueId, fieldId));
      const result = await pool.query(
        'SELECT corrected_value FROM reviews WHERE value_id=$1',
        [fieldId],
      );
      expect(result.rows).toEqual([{ corrected_value: 'true' }]);
    } finally {
      await pool.end();
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      await admin.end();
      await rm(directory, { recursive: true, force: true });
    }
  },
);
