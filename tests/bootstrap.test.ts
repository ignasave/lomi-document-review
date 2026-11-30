import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { documentDetailSchema } from '@lomi/contracts/document-detail';
import { isolatedCompose, waitFor } from './support/stack.ts';

it('runs the browser journey in CI after installing Chromium', async () => {
  const ci = await readFile('.github/workflows/ci.yml', 'utf8');
  const install = ci.indexOf('pnpm exec playwright install');
  expect(install).toBeGreaterThan(-1);
  expect(
    ci.indexOf('pnpm exec playwright test tests/e2e/meridian.spec.ts'),
  ).toBeGreaterThan(install);
});

it.skipIf(process.env.RUN_COMPOSE_SMOKE !== '1')(
  'starts the documented stack from empty volumes',
  async () => {
    const { compose, url, close } = isolatedCompose(false);
    try {
      await compose('up', '-d');
      const [api, web] = await Promise.all([
        url('api', '3001'),
        url('web', '5173'),
      ]);
      await waitFor(
        async () => (await fetch(api + '/health')).ok && (await fetch(web)).ok,
      );
      expect(await fetch(web).then((r) => r.text())).toContain('id="root"');
      expect(await fetch(api + '/docs/').then((r) => r.text())).toContain(
        'swagger-ui',
      );
      const published = await fetch(api + '/docs/json').then((r) => r.json());
      expect(published.paths['/documents'].post).toBeDefined();
      const manifest = JSON.parse(
        await readFile('fixtures/documents.json', 'utf8'),
      ) as { id: string }[];
      const list = async () =>
        (await fetch(api + '/documents').then((r) => r.json())) as {
          id: string;
          version: number;
        }[];
      const expected = manifest
        .map((d) => ({ id: d.id, version: 1 }))
        .sort((a, b) => a.id.localeCompare(b.id));
      const versions = async () =>
        (await list())
          .map(({ id, version }) => ({ id, version }))
          .sort((a, b) => a.id.localeCompare(b.id));
      expect(await versions()).toEqual(expected);
      const recorded = existsSync('fixtures/recordings/manifest.json');
      const readSeed = async () =>
        Promise.all(
          expected.map(async ({ id }) =>
            documentDetailSchema.parse(
              await fetch(api + '/documents/' + id).then((r) => r.json()),
            ),
          ),
        );
      const before = recorded ? await readSeed() : [];
      if (recorded) {
        expect(
          before.every(
            (doc) =>
              doc.status === 'extracted' && doc.extractionSource === 'recorded',
          ),
        ).toBe(true);
        expect(before.flatMap((doc) => doc.fields)).toHaveLength(16);
      }
      await compose('run', '--rm', '--no-deps', 'seed');
      expect(await versions()).toEqual(expected);
      if (recorded) expect(await readSeed()).toEqual(before);
    } finally {
      await close();
    }
  },
  240_000,
);
