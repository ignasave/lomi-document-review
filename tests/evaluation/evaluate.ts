import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ValidatedField } from '../../packages/contracts/src/validated-field.ts';
import { canCarryReview } from '../../apps/worker/src/carry-review.ts';
import {
  extractWithOfficialOpenAI,
  MODEL,
  PROMPT_VERSION,
  parseRecordedResponse,
} from '../../apps/worker/src/openai.ts';
import { readPdfPages } from '../../apps/worker/src/read-pdf-pages.ts';
import {
  documents,
  fixtureRoot,
  indexOrAbsent,
  recordingKey,
  readRecording,
} from '../../apps/worker/src/recording.ts';
import { validateEvidence } from '../../apps/worker/src/validate-evidence.ts';
import { scoreDocument } from './score.ts';

const mode = process.argv[2];
if (mode !== '--live' && mode !== '--replay')
  throw new Error('Select --live or --replay.');
if (mode === '--live' && !process.env.OPENAI_API_KEY)
  throw new Error('Set OPENAI_API_KEY before the live evaluation.');
const index = mode === '--replay' ? await indexOrAbsent() : null;
if (mode === '--replay' && !index)
  throw new Error('Run pnpm capture to record the fixture responses first.');

const expected: Record<
  string,
  Record<string, string | number | null>
> = JSON.parse(
  await readFile(new URL('./expected.json', import.meta.url), 'utf8'),
);
const scores = [];
let promptVersion: string | undefined;
const invoices = new Map<
  number,
  { pages: string[]; fields: ValidatedField[] }
>();
for (const doc of await documents()) {
  for (const version of doc.versions) {
    const pdf = await readFile(join(fixtureRoot, version.file));
    const pages = await readPdfPages(pdf);
    const capture =
      index && (await readRecording(index, doc.id, version.version, pdf));
    const versionUsed = capture?.promptVersion ?? PROMPT_VERSION;
    if (promptVersion && promptVersion !== versionUsed)
      throw new Error('Mixed prompt versions in the evaluation corpus.');
    promptVersion = versionUsed;
    const candidates = capture
      ? parseRecordedResponse(doc.type, capture.response, capture.promptVersion)
      : (await extractWithOfficialOpenAI(doc.type, pages)).fields;
    const fields = validateEvidence(doc.type, pages, candidates);
    const key = recordingKey(doc.id, version.version);
    scores.push(
      ...scoreDocument(key, expected[key], candidates, fields, pages),
    );
    if (doc.type === 'invoice')
      invoices.set(version.version, { pages, fields });
  }
}

const previous = invoices.get(1);
const revised = invoices.get(2);
if (!previous || !revised)
  throw new Error('The evaluation needs both invoice versions.');
const pending = revised.fields
  .filter((field) => {
    const prior = previous.fields.find(
      (entry) => entry.fieldKey === field.fieldKey,
    );
    return (
      !prior || !canCarryReview(prior, field, previous.pages, revised.pages)
    );
  })
  .map((field) => field.fieldKey)
  .sort();
const inherited = revised.fields.length - pending.length;
const present = scores.filter((s) => s.correct && s.expected !== null).length;
const gaps = scores.filter((s) => s.correct && s.expected === null).length;
console.log(
  JSON.stringify(
    {
      date: new Date().toISOString(),
      mode,
      model: MODEL,
      promptVersion,
      present,
      gaps,
      inherited,
      pending,
      scores,
    },
    null,
    2,
  ),
);
if (
  present !== 20 ||
  gaps !== 1 ||
  inherited !== 3 ||
  pending.join(',') !== 'due_date,total_amount'
)
  process.exitCode = 1;
