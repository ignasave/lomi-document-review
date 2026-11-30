import { pool } from '@lomi/db/client';
import { startQueueWorker } from './queue.ts';
import { runAttempt } from './run-attempt.ts';

const worker = startQueueWorker(
  process.env.REDIS_URL ?? 'redis://localhost:6379',
  runAttempt,
);
console.log('Extraction worker started.');
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await worker.close();
  await pool.end();
}
process.once(
  'SIGINT',
  () =>
    void shutdown().catch((error) => {
      console.error(error);
      process.exitCode = 1;
    }),
);
process.once(
  'SIGTERM',
  () =>
    void shutdown().catch((error) => {
      console.error(error);
      process.exitCode = 1;
    }),
);
