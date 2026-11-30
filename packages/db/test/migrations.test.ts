import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { expect, it } from 'vitest';
import { runMigrations } from '../src/migrate.ts';

it.skipIf(!process.env.TEST_DATABASE_URL)(
  'serializes migrations, detects modified SQL and rolls back a failed batch',
  async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    const schema = 'migrate_test_' + randomUUID().replaceAll('-', '');
    const directory = await mkdtemp(join(tmpdir(), 'lomi-migrations-'));
    const admin = new pg.Pool({ connectionString: url.toString() });
    url.searchParams.set('options', '-c search_path=' + schema);
    const db = new pg.Pool({ connectionString: url.toString() });
    try {
      await admin.query('CREATE SCHEMA ' + schema);
      const first = join(directory, '001_first.sql');
      const original = 'CREATE TABLE records (id integer PRIMARY KEY)';
      await writeFile(first, original);
      await Promise.all([
        runMigrations(db, directory),
        runMigrations(db, directory),
      ]);
      expect(
        (await db.query('SELECT name FROM schema_migrations')).rows,
      ).toEqual([{ name: '001_first.sql' }]);
      await writeFile(first, original + '; SELECT 1;');
      await expect(runMigrations(db, directory)).rejects.toThrow(
        'Previously applied migration changed',
      );
      await writeFile(first, original);
      await writeFile(
        join(directory, '002_entry.sql'),
        'INSERT INTO records VALUES (1)',
      );
      await writeFile(
        join(directory, '003_duplicate.sql'),
        'INSERT INTO records VALUES (1)',
      );
      await expect(runMigrations(db, directory)).rejects.toThrow(
        'duplicate key',
      );
      expect((await db.query('SELECT id FROM records')).rows).toHaveLength(0);
      expect(
        (await db.query('SELECT name FROM schema_migrations')).rows,
      ).toHaveLength(1);
    } finally {
      await db.end();
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      await admin.end();
      await rm(directory, { recursive: true, force: true });
    }
  },
);

it.skipIf(!process.env.TEST_DATABASE_URL)(
  'backfills comparison versions using the successful publications visible at the time',
  async () => {
    const db = new pg.Client({
      connectionString: process.env.TEST_DATABASE_URL,
    });
    const schema = 'lineage_' + randomUUID().replaceAll('-', '');
    const migrations = new URL('../migrations/', import.meta.url);
    await db.connect();
    try {
      await db.query('BEGIN');
      await db.query('CREATE SCHEMA ' + schema);
      await db.query('SET LOCAL search_path TO ' + schema);
      const lineage = '20261130210903_record_version_comparison.sql';
      for (const name of (await readdir(migrations)).sort()) {
        if (name.endsWith('.sql') && name < lineage)
          await db.query(await readFile(new URL(name, migrations), 'utf8'));
      }
      await db.query(`
        INSERT INTO documents (id, title, type) VALUES
          ('main', 'Invoice', 'invoice'), ('other', 'Separate invoice', 'invoice');
        INSERT INTO document_versions (document_id, version_number, pdf, status, created_at) VALUES
          ('main', 1, '', 'extracted', '2025-01-01'),
          ('main', 2, '', 'extracted', '2025-01-03'),
          ('main', 3, '', 'extracted', '2025-01-05'),
          ('main', 4, '', 'extracted', '2025-01-07'),
          ('main', 5, '', 'failed',    '2025-01-08'),
          ('main', 6, '', 'extracted', '2025-01-09'),
          ('main', 7, '', 'extracted', '2025-01-14'),
          ('other', 3, '', 'extracted', '2025-01-20');
        INSERT INTO extraction_attempts (version_id, cycle, ordinal, status, finished_at)
          SELECT v.id, 1, a.ordinal, a.status, a.finished_at::timestamptz
          FROM (VALUES (1, 1, 'succeeded', '2025-01-02'),
                       (2, 1, 'failed', '2025-01-04'),
                       (2, 2, 'succeeded', '2025-01-10'),
                       (3, 1, 'succeeded', '2025-01-08'),
                       (4, 1, 'succeeded', '2025-01-12')) AS a(version, ordinal, status, finished_at)
          JOIN document_versions v ON v.document_id = 'main' AND v.version_number = a.version;
      `);
      await db.query('SET CONSTRAINTS ALL IMMEDIATE');
      await db.query(await readFile(new URL(lineage, migrations), 'utf8'));
      const comparisons = await db.query(`
        SELECT comparison_version_number FROM document_versions
        ORDER BY document_id, version_number
      `);
      expect(comparisons.rows.map((r) => r.comparison_version_number)).toEqual([
        null,
        1,
        1,
        3,
        null,
        3,
        4,
        null,
      ]);
      await db.query('SAVEPOINT valid_lineage');
      await expect(
        db.query(`UPDATE document_versions SET comparison_version_number=2
        WHERE document_id='other' AND version_number=3`),
      ).rejects.toMatchObject({ code: '23503' });
      await db.query('ROLLBACK TO SAVEPOINT valid_lineage');
      await expect(
        db.query(`UPDATE document_versions SET comparison_version_number=3
        WHERE document_id='main' AND version_number=3`),
      ).rejects.toMatchObject({ code: '23514' });
    } finally {
      await db.query('ROLLBACK');
      await db.end();
    }
  },
);
