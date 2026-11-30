import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { documentTypeSchema } from '@lomi/contracts/document-type';
import { MODEL, promptVersionSchema } from './openai.ts';

export const fixtureRoot = fileURLToPath(
  new URL('../../../fixtures/', import.meta.url),
);
const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
const manifestSchema = z.array(
  z.object({
    id: identifier,
    type: documentTypeSchema,
    title: z.string(),
    versions: z.array(
      z.object({ version: z.number().int().positive(), file: z.string() }),
    ),
  }),
);
export async function documents(root = fixtureRoot) {
  return manifestSchema.parse(
    JSON.parse(await readFile(join(root, 'documents.json'), 'utf8')),
  );
}

const sha256 = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const recordingManifest = z.record(
  z.string(),
  z.object({ pdf: digest, capture: digest }),
);
const recording = z
  .object({
    documentId: identifier,
    version: z.number().int().positive(),
    model: z.literal(MODEL),
    capturedAt: z.iso.datetime(),
    promptVersion: promptVersionSchema,
    request: z.record(z.string(), z.unknown()),
    response: z.record(z.string(), z.unknown()),
    durationMs: z.number().int().nonnegative(),
  })
  .refine(
    (data) =>
      data.request.model === data.model && data.response.model === data.model,
    {
      message: 'Invalid extraction provenance',
    },
  );
type RecordingIndex = z.infer<typeof recordingManifest>;
export const recordingKey = (id: string, version: number) =>
  id + '.v' + version;

function payloadPath(root: string, id: string, version: number, hash?: string) {
  const directory =
    version === 1
      ? join(root, 'recordings')
      : join(root, '../tests/fixtures/openai');
  return join(
    directory,
    [recordingKey(id, version), hash, 'json'].filter(Boolean).join('.'),
  );
}

async function replaceAtomically(path: string, contents: string) {
  await mkdir(dirname(path), { recursive: true });
  const staging = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(staging, contents, { flag: 'wx' });
    await rename(staging, path);
  } finally {
    await rm(staging, { force: true });
  }
}

export async function publishRecordings(
  captures: { pdf: Uint8Array; data: unknown }[],
  root = fixtureRoot,
) {
  const index: RecordingIndex = {};
  for (const capture of captures) {
    const data = recording.parse(capture.data);
    const key = recordingKey(data.documentId, data.version);
    if (index[key])
      throw new Error('Duplicate extraction recording for ' + key);
    const contents = JSON.stringify(data, null, 2) + '\n';
    const hash = sha256(Buffer.from(contents));
    await replaceAtomically(
      payloadPath(root, data.documentId, data.version, hash),
      contents,
    );
    index[key] = { pdf: sha256(capture.pdf), capture: hash };
  }
  // Readers holding the previous index can still read all of its immutable payloads.
  await replaceAtomically(
    join(root, 'recordings', 'manifest.json'),
    JSON.stringify(index, null, 2) + '\n',
  );
}

export async function indexOrAbsent(
  root = fixtureRoot,
): Promise<RecordingIndex | null> {
  let bytes: string;
  try {
    bytes = await readFile(join(root, 'recordings', 'manifest.json'), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
  return recordingManifest.parse(JSON.parse(bytes));
}

export async function readRecording(
  index: RecordingIndex,
  id: string,
  version: number,
  pdf: Uint8Array,
  root = fixtureRoot,
) {
  const expected = index[recordingKey(id, version)];
  if (!expected || sha256(pdf) !== expected.pdf)
    throw new Error('Recording/PDF mismatch for ' + id);
  let bytes: Buffer;
  try {
    bytes = await readFile(payloadPath(root, id, version, expected.capture));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    // Older manifests used fixed payload names. Their checksums are verified identically.
    bytes = await readFile(payloadPath(root, id, version));
  }
  if (sha256(bytes) !== expected.capture)
    throw new Error('Recording checksum mismatch for ' + id);
  const data = recording.parse(JSON.parse(bytes.toString()));
  if (data.documentId !== id || data.version !== version)
    throw new Error('Invalid extraction provenance for ' + id);
  return data;
}
