import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const exec = promisify(execFile);

export default async function startCoverageServices() {
  const project = 'lomi-coverage-' + randomUUID().slice(0, 12);
  const compose = async (...args: string[]) => {
    const result = await exec('docker', [
      'compose',
      '-p',
      project,
      '-f',
      'compose.yaml',
      '-f',
      'tests/support/compose.coverage.yaml',
      ...args,
    ]);
    return result.stdout.trim();
  };
  const close = async () => {
    await compose('down', '--volumes');
  };

  try {
    await compose('up', '-d', '--wait', 'postgres', 'redis');
    const [postgres, redis] = await Promise.all([
      compose('port', 'postgres', '5432'),
      compose('port', 'redis', '6379'),
    ]);
    process.env.TEST_DATABASE_URL = `postgres://lomi:lomi@${postgres}/lomi`;
    process.env.TEST_REDIS_URL = `redis://${redis}`;
    return close;
  } catch (error) {
    await close();
    throw error;
  }
}
