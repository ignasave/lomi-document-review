import { describe, expect, it } from 'vitest';
import { formatValue, parseCorrection } from '../src/documents/presentation';
import { isActive } from '../src/documents/queries';

describe('invoice and report field presentation', () => {
  it('round trips cents and permits zero, never silently rounding user input', () => {
    expect(formatValue('money', 523029)).toBe('$5,230.29');
    expect(formatValue('money', Number.MAX_SAFE_INTEGER)).toBe(
      '$90,071,992,547,409.91',
    );
    expect(formatValue('money', -0)).toBe('$0.00');
    expect(formatValue('money', null)).toBe('No value found');
    expect(parseCorrection('money', '5230.29')).toBe(523029);
    expect(parseCorrection('money', '-0.00')).toBe(0);
    expect(() => parseCorrection('money', '12.345')).toThrow(
      'two decimal places',
    );
    expect(() => parseCorrection('money', '90071992547409.92')).toThrow(
      'smaller amount',
    );
    expect(() => parseCorrection('money', '')).toThrow(
      'Enter a corrected value',
    );
  });
  it('keeps percentage points unchanged and recognizes invalid dates', () => {
    expect(formatValue('percent', 4.2)).toBe('4.2%');
    expect(formatValue('percent', 4.123456789)).toBe('4.123456789%');
    expect(formatValue('percent', -0)).toBe('0%');
    expect(parseCorrection('percent', '-0')).toBe(0);
    expect(parseCorrection('percent', '4.2')).toBe(4.2);
    expect(formatValue('date', '2024-02-29')).toBe('Feb 29, 2024');
    expect(parseCorrection('date', '2024-02-29')).toBe('2024-02-29');
    expect(() => parseCorrection('date', '2025-02-30')).toThrow('valid date');
  });
  it('treats only queued and extracting documents as active', () => {
    expect(
      ['queued', 'extracting', 'failed', 'extracted'].map((s) =>
        isActive(s as Parameters<typeof isActive>[0]),
      ),
    ).toEqual([true, true, false, false]);
  });
});
