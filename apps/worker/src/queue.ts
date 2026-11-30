import { Queue, Worker } from 'bullmq';
import { versionJobSchema, type VersionJob } from '@lomi/contracts/version-job';
import { sanitizeDatabaseError } from '@lomi/db/errors';
import type { AttemptLease } from '@lomi/contracts/attempt-lease';
import {
  claimAttempt,
  pendingJobs,
  reconcileExpired,
  renewLease,
  RENEW_MS,
} from './attempts.ts';

export const QUEUE = 'document-extraction';
export const RECONCILE_MS = 5_000;

function connectionFor(redisUrl: string) {
  const url = new URL(redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    db: Number(url.pathname.slice(1) || 0),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

export async function reconcileQueue(queue: Queue<VersionJob>) {
  await reconcileExpired();
  const jobs = await pendingJobs();
  if (!jobs.length) return;
  await queue.addBulk(
    jobs.map((job) => ({
      name: 'extract-version',
      data: { versionId: job.versionId },
      opts: {
        jobId: `${job.versionId}-${job.cycle}-${job.ordinal}`,
        removeOnComplete: true,
        removeOnFail: true,
      },
    })),
  );
}

export function startQueueWorker(
  redisUrl: string,
  processAttempt: (lease: AttemptLease) => Promise<void>,
) {
  const connection = connectionFor(redisUrl);
  const queue = new Queue<VersionJob>(QUEUE, {
    connection: { ...connection, maxRetriesPerRequest: 1 },
  });
  const logError = (error: Error) =>
    console.error('Extraction queue:', sanitizeDatabaseError(error).message);
  queue.on('error', logError);
  const worker = new Worker<VersionJob>(
    QUEUE,
    async (job) => {
      let timer: NodeJS.Timeout | undefined;
      try {
        const { versionId } = versionJobSchema.parse(job.data);
        const lease = await claimAttempt(versionId);
        if (!lease) return;
        timer = setInterval(() => {
          void renewLease(lease)
            .then((renewed) => {
              if (!renewed) clearInterval(timer);
            })
            .catch(logError);
        }, RENEW_MS);
        await processAttempt(lease);
      } catch (error) {
        // BullMQ persists a failed processor's message and stack in Redis.
        throw sanitizeDatabaseError(error);
      } finally {
        clearInterval(timer);
      }
    },
    {
      connection: { ...connection, maxRetriesPerRequest: null },
      concurrency: 2,
    },
  );
  worker.on('error', logError);
  worker.on('failed', (_, err) => logError(err));
  let inFlight: Promise<void> | undefined;
  const tick = () => {
    if (!inFlight)
      inFlight = reconcileQueue(queue)
        .catch(logError)
        .finally(() => {
          inFlight = undefined;
        });
  };
  tick();
  const interval = setInterval(tick, RECONCILE_MS);
  return {
    async close() {
      clearInterval(interval);
      await worker.close();
      await inFlight;
      await queue.close();
    },
  };
}
