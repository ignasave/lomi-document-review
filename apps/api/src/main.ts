import { pool } from '@lomi/db/client';
import { buildApp } from './app.ts';

const app = await buildApp();
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 3001) });
async function shutdown() {
  await app.close();
  await pool.end();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
