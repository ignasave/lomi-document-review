import { describe, expect, it } from 'vitest';
import { validateEvidence } from '../src/validate-evidence.ts';
import { canCarryReview } from '../src/carry-review.ts';
import type { EvidenceCandidate } from '@lomi/contracts/evidence-candidate';

const pages = ['Total Due: $6,126.45\nDate due: 2025-11-13'];
const total: EvidenceCandidate = {
  fieldKey: 'total_amount',
  value: 612645,
  page: 1,
  quote: 'Total Due: $6,126.45',
  reason: null,
};
const getTotal = (fields: EvidenceCandidate[]) =>
  validateEvidence('invoice', pages, fields).find(
    (f) => f.fieldKey === 'total_amount',
  );
describe('version-scoped evidence', () => {
  it('keeps a supported value and fills missing fields', () => {
    expect(getTotal([total])).toEqual(total);
    expect(validateEvidence('invoice', pages, [total])).toHaveLength(5);
  });
  it.each([
    { value: 523029 },
    { quote: 'Total Due: $6,126' },
    { page: 2 },
    { quote: '' },
  ])('turns unsupported candidates into gaps', (change) => {
    expect(getTotal([{ ...total, ...change }])).toMatchObject({
      value: null,
      quote: null,
      reason: expect.any(String),
    });
  });
  it('never chooses between repeated candidates', () => {
    expect(getTotal([total, total])?.value).toBeNull();
  });
  it('reads signed and accounting amounts, with cents preserved', () => {
    for (const quote of [
      'Total Due: -$1,235.20',
      'Total Due: ($1,235.20)',
      'Credit: −1235.20 USD',
    ]) {
      const read = (value: number) =>
        validateEvidence('invoice', [quote], [{ ...total, value, quote }]).find(
          (f) => f.fieldKey === 'total_amount',
        )?.value;
      expect(read(-123520)).toBe(-123520);
      expect(read(123520)).toBeNull();
    }
    expect(
      validateEvidence(
        'invoice',
        ['Tax rate 4.25%'],
        [{ ...total, quote: 'Tax rate 4.25%', value: 425 }],
      ).find((f) => f.fieldKey === 'total_amount')?.value,
    ).toBeNull();
  });
  it('checks even dates and textual values against their own page', () => {
    const date = {
      ...total,
      fieldKey: 'due_date',
      value: '2025-11-14',
      quote: 'Date due: 2025-11-13',
    };
    expect(
      validateEvidence('invoice', pages, [date]).find(
        (f) => f.fieldKey === 'due_date',
      )?.value,
    ).toBeNull();
  });
  it.each([
    ['February 29th, 2024', '2024-02-29', '2024-02-29'],
    ['Due 13 November 2025', '2025-11-13', '2025-11-13'],
    ['Due 13/11/2025', '2025-11-13', '2025-11-13'],
    ['Due Sept 14, 2025', '2025-09-14', '2025-09-14'],
    ['Due 09/10/2025', '2025-10-09', null],
    ['Due 09/10/2025', '2025-09-10', '2025-09-10'],
    ['Due 2025-11-130', '2025-11-13', null],
    ['2025-02-30', '2025-02-30', null],
  ] as const)(
    'validates the calendar date in the passage %s',
    (quote, value, expected) => {
      const candidate = { ...total, fieldKey: 'due_date', quote, value };
      const fields = validateEvidence(
        'invoice',
        [candidate.quote],
        [candidate],
      );
      expect(fields.find((field) => field.fieldKey === 'due_date')?.value).toBe(
        expected,
      );
    },
  );
  it.each([
    ['Unit price: USD 12.345', 1234],
    ['Change: 1,200.045 percent', 120004],
  ] as const)(
    'rejects a monetary candidate based on a truncated amount in %s',
    (quote, value) => {
      const field = validateEvidence(
        'invoice',
        [quote],
        [{ ...total, quote, value }],
      ).find((candidate) => candidate.fieldKey === 'total_amount');
      expect(field).toMatchObject({
        value: null,
        quote: null,
        reason: expect.any(String),
      });
    },
  );
  it.each([
    [
      'market_report',
      'year_over_year_rent_growth',
      'Year-over-year change: −4.2%',
      4.2,
    ],
    ['lease', 'term_months', 'Lease term adjustment: −12 months', 12],
  ] as const)(
    'preserves the minus sign of %s %s',
    (type, fieldKey, quote, magnitude) => {
      const read = (value: number) =>
        validateEvidence(
          type,
          [quote],
          [{ fieldKey, value, page: 1, quote, reason: null }],
        ).find((field) => field.fieldKey === fieldKey);
      expect(read(magnitude)?.value).toBeNull();
      expect(read(-magnitude)).toMatchObject({ value: -magnitude, quote });
    },
  );
  it('carries verifiable evidence over layout changes only', () => {
    const shifted = { ...total, page: 2, quote: 'Total Due:\n$6,126.45' };
    expect(
      canCarryReview(total, shifted, pages, ['cover', shifted.quote]),
    ).toBe(true);
    expect(
      canCarryReview(total, { ...total, quote: 'Total Due: $1' }, pages, [
        'Total Due: $1',
      ]),
    ).toBe(false);
    expect(canCarryReview(total, total, pages, [])).toBe(false);
  });
  it('requires the same raw value even when the passage supports both dates', () => {
    const quote = 'Issued 2025-09-14, due 2025-10-14';
    const before = { page: 1, quote, value: '2025-10-14' };
    const after = { ...before, value: '2025-09-14' };
    expect(canCarryReview(before, after, [quote], [quote])).toBe(false);
  });
  it('allows a different quote length when the reviewed passage survives on the cited page', () => {
    const quote = 'Invoice Number: INV-7';
    const before = { page: 1, quote, value: 'INV-7' };
    const short = { ...before, page: 2, quote: 'INV-7' };
    expect(canCarryReview(before, short, [quote], ['Cover', quote])).toBe(true);
    const wider = { ...before, quote: 'Revised invoice — ' + quote };
    expect(canCarryReview(before, wider, [quote], [wider.quote])).toBe(true);
    expect(canCarryReview(before, short, [quote], [quote, 'Ref: INV-7'])).toBe(
      false,
    );
    expect(
      canCarryReview(before, short, [quote], ['Cover', quote + '\nRef: INV-7']),
    ).toBe(false);
  });
  it.each(['INV-70', 'INV-7-A', 'INV-7.2', 'INV-7/A', 'INV-7_2'])(
    'rejects a nested citation that only matches a prefix of %s',
    (extended) => {
      const value = 'INV-7';
      const label = 'Invoice Number: ' + value;
      const longerId = 'Invoice Number: ' + extended;
      const short = { page: 1, quote: value, value };
      const long = { page: 1, quote: label, value };
      expect(canCarryReview(long, short, [label], [longerId])).toBe(false);
      expect(canCarryReview(short, long, [value], [longerId])).toBe(false);
      expect(
        canCarryReview(
          short,
          { ...long, quote: longerId },
          [value],
          [longerId],
        ),
      ).toBe(false);
    },
  );
  it('keeps a complete dotted invoice ID beside punctuation and similar IDs on its new page', () => {
    const value = 'INV-72.4';
    const quote = 'Invoice Number: ' + value;
    const previous = { page: 1, quote, value };
    const current = { page: 2, quote: value, value };
    const page = '(' + quote + '), revised. Related invoice: INV-72.41.';
    expect(canCarryReview(previous, current, [quote], ['Cover', page])).toBe(
      true,
    );
  });
  it.each([
    ['Growth: 1,200%', 1200, 200],
    ['Growth: −.5 percent', -0.5, 5],
    ['Growth: .5%', 0.5, 5],
    ['Growth: 3,8%', null, 8],
  ] as const)(
    'only matches a whole percentage in %s',
    (quote, supported, unsupported) => {
      const read = (value: number) =>
        validateEvidence(
          'market_report',
          [quote],
          [{ ...total, fieldKey: 'year_over_year_rent_growth', quote, value }],
        ).find((field) => field.fieldKey === 'year_over_year_rent_growth')
          ?.value;
      expect(read(unsupported)).toBeNull();
      if (supported !== null) expect(read(supported)).toBe(supported);
    },
  );
});
