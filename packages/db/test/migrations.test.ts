import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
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
