import { expect, it } from 'vitest';
import { centsToDollars, parseDollars } from '../src/money.ts';

it('round-trips decimal dollars at the safe integer boundaries', () => {
  for (const [text, cents] of [
    ['0.00', 0],
    ['-0.01', -1],
    ['1.15', 115],
    ['90071992547409.90', Number.MAX_SAFE_INTEGER - 1],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
    ['-90071992547409.91', Number.MIN_SAFE_INTEGER],
  ] as const) {
    expect(parseDollars(text)).toBe(cents);
    expect(centsToDollars(cents)).toBe(text);
  }
  expect(parseDollars('-0.00')).toBe(0);
});

it('distinguishes unsafe cents from malformed or overprecise amounts', () => {
  for (const text of ['90071992547409.92', '-90071992547409.92']) {
    expect(parseDollars(text)).toBe('overflow');
  }
  for (const text of ['', '1.005', '1.230', '1e2', '$1.00', '1,234.56']) {
    expect(parseDollars(text)).toBe('invalid');
  }
});
