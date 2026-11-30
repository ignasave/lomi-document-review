import type { EvidenceCandidate } from '../../packages/contracts/src/evidence-candidate.ts';
import type { ValidatedField } from '../../packages/contracts/src/validated-field.ts';

type Value = string | number | null;
const normalize = (value: unknown) =>
  typeof value === 'string'
    ? value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
    : value;

export function scoreDocument(
  document: string,
  expected: Record<string, Value>,
  candidates: EvidenceCandidate[],
  fields: ValidatedField[],
  pages: string[],
) {
  return Object.entries(expected).map(([field, reference]) => {
    const got = fields.find((entry) => entry.fieldKey === field);
    const raw = candidates.filter((entry) => entry.fieldKey === field);
    const observedGap =
      raw.length === 1 &&
      raw[0].value === null &&
      !!raw[0].reason?.trim() &&
      raw[0].quote === null &&
      raw[0].page === null;
    const verifiedQuote =
      !!got?.quote && !!got.page && !!pages[got.page - 1]?.includes(got.quote);
    return {
      document,
      field,
      expected: reference,
      actual: got?.value,
      page: got?.page,
      quote: got?.quote,
      reason: got?.reason,
      correct:
        !!got &&
        normalize(reference) === normalize(got.value) &&
        (reference === null ? observedGap : verifiedQuote),
    };
  });
}
