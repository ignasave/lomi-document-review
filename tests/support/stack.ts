import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

const exec = promisify(execFile);

export async function waitFor(
  check: () => Promise<boolean>,
  timeout = 120_000,
) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await delay(400);
  }
  throw new Error('Timed out waiting for test service.');
}

export function isolatedCompose(controlled: boolean) {
  const name = 'lomi-test-' + randomUUID().slice(0, 12);
  const env = {
    ...process.env,
    API_PORT: '0',
    WEB_PORT: '0',
    OPENAI_API_KEY: '',
    LOMI_IMAGE: name + ':local',
  };
  const files = ['-f', 'compose.yaml'];
  if (controlled) files.push('-f', 'tests/support/compose.test.yaml');

  const compose = async (...args: string[]) =>
    (
      await exec('docker', ['compose', '-p', name, ...files, ...args], {
        env,
        timeout: 240_000,
        maxBuffer: 8 * 1024 * 1024,
      })
    ).stdout;
  const url = async (service: string, port: string) =>
    'http://' + (await compose('port', service, port)).trim();
  const close = async () => {
    await compose('down', '-v', '--remove-orphans');
    await exec('docker', ['image', 'rm', env.LOMI_IMAGE]).catch(() => {});
  };
  return { compose, url, close };
}

export async function startTestStack() {
  const { compose, url, close } = isolatedCompose(true);
  try {
    await compose('build', 'api');
    await compose('up', '-d', '--no-build');
    const [api, web, provider] = await Promise.all([
      url('api', '3001'),
      url('web', '5173'),
      url('provider', '4010'),
    ]);
    await waitFor(async () => {
      const list = (await fetch(api + '/documents').then((r) => r.json())) as {
        status: string;
      }[];
      return (
        list.length === 3 &&
        list.every((row) => row.status === 'extracted') &&
        (await fetch(web)).ok
      );
    });
    return { api, web, provider, compose, close };
  } catch (err) {
    console.error(
      await compose('logs', '--tail', '20', 'api', 'seed', 'worker').catch(
        () => '',
      ),
    );
    await close();
    throw err;
  }
}
