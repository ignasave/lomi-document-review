import pg, { type PoolClient, type Pool } from 'pg'

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
pool.on('error', (error) => console.error('Postgres idle connection:', error.message))

export async function transaction<T>(
  work: (client: PoolClient) => Promise<T>,
  database: Pool = pool,
): Promise<T> {
  const client = await database.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
