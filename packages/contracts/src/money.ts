import BigNumber from 'bignumber.js';

/** Convert a plain decimal dollar amount to integer cents suitable for JSON. */
export function parseDollars(text: string): number | 'invalid' | 'overflow' {
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(text)) return 'invalid';
  const cents = new BigNumber(text).shiftedBy(2);
  if (cents.abs().gt(Number.MAX_SAFE_INTEGER)) return 'overflow';
  return cents.isZero() ? 0 : cents.toNumber();
}

export function centsToDollars(cents: number): string {
  return new BigNumber(cents).shiftedBy(-2).toFixed(2);
}
