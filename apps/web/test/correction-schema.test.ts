import { describe, expect, it } from 'vitest';
import { correctionFormSchema } from '../src/documents/review/correction-schema';

describe('correction form values', () => {
  it('converts dollars to exact cents and rejects fractional cents and overflow', () => {
    const schema = correctionFormSchema('money');
    expect(schema.parse({ value: ' 5230.29 ', note: ' verified ' })).toEqual({
      value: 523029,
      note: 'verified',
    });
    expect(schema.parse({ value: '-0.00', note: '' }).value).toBe(0);
    expect(() => schema.parse({ value: '12.345', note: '' })).toThrow(
      'two decimal places',
    );
    expect(() =>
      schema.parse({ value: '90071992547409.92', note: '' }),
    ).toThrow('smaller amount');
  });

  it.each(['number', 'percent'] as const)(
    'requires a finite %s without scaling it',
    (type) => {
      const schema = correctionFormSchema(type);
      expect(schema.parse({ value: '4.2', note: '' }).value).toBe(4.2);
      expect(schema.parse({ value: '-0', note: '' }).value).toBe(0);
      expect(() => schema.parse({ value: 'Infinity', note: '' })).toThrow(
        'Enter a number',
      );
      expect(() => schema.parse({ value: '   ', note: '' })).toThrow(
        'Enter a corrected value',
      );
    },
  );

  it('validates calendar dates and preserves numeric-looking text', () => {
    const dates = correctionFormSchema('date');
    expect(dates.parse({ value: '2024-02-29', note: '' }).value).toBe(
      '2024-02-29',
    );
    expect(() => dates.parse({ value: '2025-02-30', note: '' })).toThrow(
      'valid date',
    );
    expect(
      correctionFormSchema('string').parse({ value: ' 001 ', note: '' }).value,
    ).toBe('001');
  });
});
