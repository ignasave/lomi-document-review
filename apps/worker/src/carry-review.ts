import type { ValidatedField } from '@lomi/contracts/validated-field';

type Evidence = Pick<ValidatedField, 'page' | 'quote' | 'value'>;
function checkedQuote(evidence: Evidence, pages: string[]): string | null {
  const { page, quote, value } = evidence;
  if (
    value === null ||
    !page ||
    !quote?.trim() ||
    !pages[page - 1]?.includes(quote)
  )
    return null;
  return quote.trim().replace(/\s+/g, ' ');
}

// The caller pairs the same document and field across consecutive version numbers.
export function canCarryReview(
  previous: Evidence,
  current: Evidence,
  previousPages: string[],
  currentPages: string[],
) {
  const before = checkedQuote(previous, previousPages);
  return before !== null && before === checkedQuote(current, currentPages);
}
