import { expect, it } from 'vitest';
import type { EvidenceCandidate } from '../../packages/contracts/src/evidence-candidate.ts';
import { validateEvidence } from '../../apps/worker/src/validate-evidence.ts';
import { scoreDocument } from './score.ts';

it('credits a real provider gap and rejects discarded or missing guesses', () => {
  const fieldKey = 'median_household_income';
  const intentional = {
    fieldKey,
    value: null,
    page: null,
    quote: null,
    reason: 'Income is absent.',
  };
  const pages = ['No income figures.'];
  const score = (candidates: EvidenceCandidate[]) =>
    scoreDocument(
      'market',
      { [fieldKey]: null },
      candidates,
      validateEvidence('market_report', pages, candidates),
      pages,
    )[0].correct;
  expect(score([intentional])).toBe(true);
  expect(score([])).toBe(false);
  expect(score([intentional, intentional])).toBe(false);
  expect(score([{ ...intentional, reason: '  ' }])).toBe(false);
  expect(
    score([{ ...intentional, value: 50000, quote: '$500', page: 1 }]),
  ).toBe(false);
});
