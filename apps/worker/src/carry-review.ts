import type { ValidatedField } from '@lomi/contracts/validated-field';

type Evidence = Pick<ValidatedField, 'page' | 'quote' | 'value'>;
function normalize(text: string) {
  return text.trim().replace(/\s+/g, ' ');
}

function checkedPassage({ page, quote }: Evidence, pages: string[]) {
  const text = page && pages[page - 1];
  if (!text || !quote?.trim() || !text.includes(quote)) return null;
  return { quote: normalize(quote), text };
}

function completePassage(quote: string) {
  // A period, slash or hyphen can join ID segments; punctuation around the passage is fine.
  const literal = quote.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    String.raw`(?<![\p{L}\p{M}\p{N}_][./-]?)${literal}(?![./-]?[\p{L}\p{M}\p{N}_])`,
    'gu',
  );
}

// Compare against the passage the human reviewed, even after several inherited decisions.
export function canCarryReview(
  previous: Evidence,
  current: Evidence,
  previousPages: string[],
  currentPages: string[],
) {
  if (previous.value === null || previous.value !== current.value) return false;
  const before = checkedPassage(previous, previousPages);
  const after = checkedPassage(current, currentPages);
  if (!before || !after) return false;
  if (before.quote === after.quote) return true;
  const originalPattern = completePassage(before.quote);
  const currentPattern = completePassage(after.quote);
  const page = normalize(after.text);
  if (after.quote.length > before.quote.length)
    return originalPattern.test(after.quote) && currentPattern.test(page);

  // A shorter citation is ambiguous if it could refer to another occurrence on its page.
  return (
    currentPattern.test(before.quote) &&
    originalPattern.test(page) &&
    page.match(currentPattern)?.length === 1
  );
}
