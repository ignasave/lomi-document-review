import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { documents, fixtureRoot, publishRecordings } from './recording.ts';
import { readPdfPages } from './read-pdf-pages.ts';
import { extractWithOfficialOpenAI, PROMPT_VERSION } from './openai.ts';

if (!process.env.OPENAI_API_KEY)
  throw new Error('Set OPENAI_API_KEY before capturing real model responses.');
const captures = [];
for (const doc of await documents()) {
  for (const version of doc.versions) {
    const pdf = await readFile(join(fixtureRoot, version.file));
    const pages = await readPdfPages(pdf);
    const result = await extractWithOfficialOpenAI(doc.type, pages);
    captures.push({
      pdf,
      data: {
        documentId: doc.id,
        version: version.version,
        model: result.model,
        promptVersion: PROMPT_VERSION,
        capturedAt: new Date().toISOString(),
        request: result.request,
        response: result.response,
        durationMs: result.durationMs,
      },
    });
  }
}
await publishRecordings(captures);
console.log(
  'Saved three initial extractions and the test-only invoice revision.',
);
