import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  MODEL,
  PROMPT_VERSION,
  extractWithOfficialOpenAI,
  parseRecordedResponse,
} from '../src/openai.ts';
import {
  fixtureRoot,
  indexOrAbsent,
  publishRecordings,
  readRecording,
} from '../src/recording.ts';
import { readPdfPages } from '../src/read-pdf-pages.ts';
import { validateEvidence } from '../src/validate-evidence.ts';

const documentId = 'doc-invoice-001';
const key = documentId + '.v1';
let temp: string;
let root: string;
const pdf = await readFile(join(fixtureRoot, 'documents/invoice-001.pdf'));
const candidate = {
  fieldKey: 'invoice_number',
  value: 'INV-2025-0847',
  page: 1,
  quote: 'Invoice Number: INV-2025-0847',
  reason: null,
};
const response = {
  id: 'only-for-testing',
  object: 'response',
  status: 'completed',
  model: MODEL,
  output: [
    {
      id: 'message',
      type: 'message',
      role: 'assistant',
      status: 'completed',
      content: [
        {
          type: 'output_text',
          text: JSON.stringify({ fields: [candidate] }),
          annotations: [],
        },
      ],
    },
  ],
};
function sample(id: string, version = 1) {
  return {
    pdf,
    data: {
      documentId,
      version,
      model: MODEL,
      promptVersion: PROMPT_VERSION,
      capturedAt: '2025-01-01T00:00:00.000Z',
      request: { model: MODEL },
      response: { ...response, id },
      durationMs: 1,
    },
  };
}
beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), 'lomi-capture-test-'));
  root = join(temp, 'fixtures');
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(temp, { force: true, recursive: true });
});

it('pins real capture and scoring to OpenAI even if the environment specifies a different URL', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test-placeholder');
  vi.stubEnv('OPENAI_BASE_URL', 'http://127.0.0.1:1/v1');
  const fetchImpl = vi.fn(
    async (_url: unknown) =>
      new Response(JSON.stringify(response), {
        headers: { 'content-type': 'application/json' },
      }),
  );
  vi.stubGlobal('fetch', fetchImpl);
  await extractWithOfficialOpenAI('invoice', ['Invoice Number: INV-2025-0847']);
  expect(String(fetchImpl.mock.calls[0][0])).toBe(
    'https://api.openai.com/v1/responses',
  );
});

it('keeps old snapshots readable, puts the revision in test fixtures and rechecks evidence against the PDF', async () => {
  await publishRecordings([sample('first'), sample('revision', 2)], root);
  const before = (await indexOrAbsent(root))!;
  await publishRecordings([sample('second'), sample('revision', 2)], root);
  const after = (await indexOrAbsent(root))!;
  expect(before[key].capture).not.toBe(after[key].capture);
  const read = (index: typeof before) =>
    readRecording(index, documentId, 1, pdf, root);
  expect((await read(before)).response.id).toBe('first');
  const replay = await read(after);
  expect(replay.response.id).toBe('second');
  const pages = await readPdfPages(pdf);
  const fields = validateEvidence(
    'invoice',
    pages,
    parseRecordedResponse('invoice', replay.response),
  );
  expect(fields.find((f) => f.fieldKey === candidate.fieldKey)).toEqual(
    candidate,
  );
  const revisionKey = documentId + '.v2';
  const revision = join(
    temp,
    'tests/fixtures/openai',
    revisionKey + '.' + before[revisionKey].capture + '.json',
  );
  expect(JSON.parse(await readFile(revision, 'utf8')).response.id).toBe(
    'revision',
  );
});

it('preserves the published manifest when the next batch fails after staging a payload', async () => {
  await publishRecordings([sample('original')], root);
  const before = (await indexOrAbsent(root))!;
  const invalid = sample('bad-model', 2);
  invalid.data.response.model = 'another-model';
  await expect(
    publishRecordings([sample('staged'), invalid], root),
  ).rejects.toThrow('provenance');
  const after = (await indexOrAbsent(root))!;
  expect(after).toEqual(before);
  expect(
    (await readRecording(after, documentId, 1, pdf, root)).response.id,
  ).toBe('original');
});

it('rejects altered PDF or capture bytes and verifies legacy fixed-name payloads', async () => {
  await publishRecordings([sample('original')], root);
  const index = (await indexOrAbsent(root))!;
  await expect(
    readRecording(index, documentId, 1, Buffer.from('altered'), root),
  ).rejects.toThrow('PDF mismatch');
  const legacy = join(root, 'recordings', key + '.json');
  const filepath = join(
    root,
    'recordings',
    key + '.' + index[key].capture + '.json',
  );
  await rename(filepath, legacy);
  expect(
    (await readRecording(index, documentId, 1, pdf, root)).response.id,
  ).toBe('original');
  await writeFile(legacy, '{}');
  await expect(readRecording(index, documentId, 1, pdf, root)).rejects.toThrow(
    'checksum mismatch',
  );
});
