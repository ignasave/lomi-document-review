import { describe, expect, it } from 'vitest';
import { formatValue } from '../src/documents/presentation';
import { isActive } from '../src/documents/queries';

describe('invoice and report field presentation', () => {
  it('displays exact cents and distinguishes zero from a missing amount', () => {
    expect(formatValue('money', 523029)).toBe('$5,230.29');
    expect(formatValue('money', Number.MAX_SAFE_INTEGER)).toBe(
      '$90,071,992,547,409.91',
    );
    expect(formatValue('money', -0)).toBe('$0.00');
    expect(formatValue('money', null)).toBe('No value found');
  });
  it('displays percentage points and calendar dates', () => {
    expect(formatValue('percent', 4.2)).toBe('4.2%');
    expect(formatValue('percent', 4.123456789)).toBe('4.123456789%');
    expect(formatValue('percent', -0)).toBe('0%');
    expect(formatValue('date', '2024-02-29')).toBe('Feb 29, 2024');
  });
  it('treats only queued and extracting documents as active', () => {
    expect(
      ['queued', 'extracting', 'failed', 'extracted'].map((s) =>
        isActive(s as Parameters<typeof isActive>[0]),
      ),
    ).toEqual([true, true, false, false]);
  });
});
