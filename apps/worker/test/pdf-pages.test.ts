import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { readPdfPages } from '../src/read-pdf-pages.ts';

it.each([
  ['invoice-001.pdf', '$5,230.29'],
  ['invoice-001.v2.pdf', '$6,126.45'],
  ['lease-excerpt-001.pdf', 'Dana Okafor'],
  ['market-report-excerpt-001.pdf', 'Eastport-Harborview Submarket'],
])('parses the page of %s', async (file, reference) => {
  const bytes = await readFile(
    new URL('../../../fixtures/documents/' + file, import.meta.url),
  );
  const pages = await readPdfPages(bytes);
  expect(pages).toHaveLength(1);
  expect(pages[0]).toContain(reference);
});
it('preserves a visible parsing failure for unreadable PDFs', async () => {
  await expect(readPdfPages(Buffer.alloc(0))).rejects.toMatchObject({
    code: 'PDF_PARSE_FAILED',
  });
});
