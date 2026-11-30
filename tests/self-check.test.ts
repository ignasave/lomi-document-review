import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { documents, recordingKey } from '../apps/worker/src/recording.ts';

describe('delivery assets', () => {
  it('includes only the prescribed version numbers and fields', async () => {
    const docs = await documents();
    expect(docs.map((d) => d.versions.map((v) => v.version))).toEqual([
      [1, 2],
      [1],
      [1],
    ]);
    const expected = JSON.parse(
      await readFile('tests/evaluation/expected.json', 'utf8'),
    );
    expect(
      docs
        .flatMap((d) => d.versions.map((v) => recordingKey(d.id, v.version)))
        .sort(),
    ).toEqual(Object.keys(expected).sort());
    expect(
      Object.values(expected).flatMap((v) => Object.values(v as object)),
    ).toHaveLength(21);
    const [first, second] = await Promise.all([
      readFile('fixtures/documents/invoice-001.pdf'),
      readFile('fixtures/documents/invoice-001.v2.pdf'),
    ]);
    expect(first.equals(second)).toBe(false);
  });
  it('documents API credentials before startup and provides interactive API docs', async () => {
    const guide = await readFile('README.md', 'utf8');
    expect(guide).toContain('https://platform.openai.com/api-keys');
    expect(guide).toContain('OPENAI_API_KEY=');
    expect(guide.indexOf('OPENAI_API_KEY=')).toBeLessThan(
      guide.indexOf('docker compose up'),
    );
    expect(guide).toContain('/docs/');
  });
});
