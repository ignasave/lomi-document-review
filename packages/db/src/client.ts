import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg, { type Pool } from 'pg';
import * as schema from './schema.ts';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
pool.on('error', (error) =>
  console.error('Postgres idle connection:', error.message),
);

export function createDatabase(database: Pool): NodePgDatabase<typeof schema> {
  return drizzle(database, { schema });
}

export const db = createDatabase(pool);
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
