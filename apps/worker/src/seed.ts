import { join, resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { createDatabase, pool } from '@lomi/db/client';
import { sanitizeDatabaseError } from '@lomi/db/errors';
import {
  documents as documentTable,
  documentVersions,
  extractionAttempts,
} from '@lomi/db/schema';
import {
  documents,
  fixtureRoot,
  indexOrAbsent,
  readRecording,
} from './recording.ts';
import { readPdfPages } from './read-pdf-pages.ts';
import { validateEvidence } from './validate-evidence.ts';
import { parseRecordedResponse } from './openai.ts';
import { insertFields } from './run-attempt.ts';

export async function seedDocuments(root = fixtureRoot, database = pool) {
  const index = await indexOrAbsent(root);
  const docs = await documents(root);
  const inputs = await Promise.all(
    docs.map(async (doc) => {
      const first = doc.versions.find((v) => v.version === 1);
      if (!first) throw new Error('Missing initial PDF for ' + doc.id);
      const pdf = await readFile(join(root, first.file));
      const capture =
        index && (await readRecording(index, doc.id, 1, pdf, root));
      const pages = capture ? await readPdfPages(pdf) : [];
      const fields = capture
        ? validateEvidence(
            doc.type,
            pages,
            parseRecordedResponse(
              doc.type,
              capture.response,
              capture.promptVersion,
            ),
          )
        : [];
      return { doc, pdf, capture, pages, fields };
    }),
  );
  await createDatabase(database).transaction(async (tx) => {
    for (const { doc, pdf, capture, pages, fields } of inputs) {
      await tx
        .insert(documentTable)
        .values({ id: doc.id, title: doc.title, type: doc.type })
        .onConflictDoNothing({ target: documentTable.id });
      await tx
        .select({ id: documentTable.id })
        .from(documentTable)
        .where(eq(documentTable.id, doc.id))
        .for('update');
      const [version] = await tx
        .insert(documentVersions)
        .values({ documentId: doc.id, versionNumber: 1, pdf })
        .onConflictDoNothing({
          target: [documentVersions.documentId, documentVersions.versionNumber],
        })
        .returning({ id: documentVersions.id });
      if (!version || !capture) continue;
      const usage = capture.response.usage as {
        input_tokens?: number;
        output_tokens?: number;
      } | null;
      const [attempt] = await tx
        .insert(extractionAttempts)
        .values({
          versionId: version.id,
          cycle: 1,
          ordinal: 1,
          status: 'succeeded',
          source: 'recorded',
          model: capture.model,
          prompt: capture.request,
          rawResponse: capture.response,
          durationMs: capture.durationMs,
          inputTokens: usage?.input_tokens,
          outputTokens: usage?.output_tokens,
          finishedAt: sql`now()`,
        })
        .returning({ id: extractionAttempts.id });
      await insertFields(tx, version.id, doc.type, fields);
      await tx
        .update(documentVersions)
        .set({
          status: 'extracted',
          pages,
          currentAttemptId: attempt.id,
          attemptsUsed: 1,
        })
        .where(eq(documentVersions.id, version.id));
    }
  });
  return index ? 'recorded' : 'live';
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const source = await seedDocuments();
    console.log(
      source === 'recorded'
        ? 'Initialized v1 documents from verified recordings.'
        : 'Initialized v1 documents for live extraction.',
    );
  } catch (error) {
    throw sanitizeDatabaseError(error);
  } finally {
    await pool.end();
  }
}
