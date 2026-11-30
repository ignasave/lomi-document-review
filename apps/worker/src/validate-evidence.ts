import { parseCalendarDate } from '@lomi/contracts/calendar-date';
import type { DocumentType } from '@lomi/contracts/document-type';
import type { EvidenceCandidate } from '@lomi/contracts/evidence-candidate';
import type { ValidatedField } from '@lomi/contracts/validated-field';
import { extractionMessages } from '@lomi/contracts/extraction-messages';
import { parseDollars } from '@lomi/contracts/money';
import type { FieldType } from '@lomi/contracts/field-type';
import { catalog } from './catalog.ts';

const words = (s: string) =>
  s.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
const monthName = new Intl.DateTimeFormat('en', {
  month: 'long',
  timeZone: 'UTC',
});

function includesDate(quote: string, value: string) {
  const date = parseCalendarDate(value);
  if (!date) return false;
  if (new RegExp(`\\b${value}\\b`).test(quote)) return true;
  const month = monthName.format(date);
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  const y = date.getUTCFullYear();
  const shortMonth = m === 9 ? 'Sept?' : month.slice(0, 3);
  const namedMonth = `(?:${month}|${shortMonth}\\.?)`;
  const day = `0?${d}(?:st|nd|rd|th)?`;
  return (
    new RegExp(
      `\\b(?:${namedMonth}\\s+${day}|${day}\\s+${namedMonth}),?\\s+${y}\\b`,
      'i',
    ).test(quote) ||
    new RegExp(`\\b0?${m}/0?${d}/${y}\\b`).test(quote) ||
    (d > 12 && new RegExp(`\\b${d}/0?${m}/${y}\\b`).test(quote))
  );
}

function includesMoney(quote: string, cents: number): boolean {
  if (!Number.isSafeInteger(cents)) return false;
  const amounts =
    /(?<![\w.,])(?<open>\()?\s*(?<sign>[-−])?\s*(?<currency>[$€£¥]|USD\b|EUR\b|GBP\b)?\s*(?<postSign>[-−])?(?<amount>\d{1,3}(?:,\d{3})+|\d+)(?<fraction>\.\d{1,2})?(?!\d|[.,]\d)\s*(?<unit>dollars?\b|euros?\b|pounds?\b|USD\b|EUR\b|GBP\b)?\s*(?<close>\))?/giu;
  for (const match of quote.matchAll(amounts)) {
    const g = match.groups!;
    if (!g.currency && !g.unit && !g.fraction) continue;
    // A decimal percentage is not a bare monetary amount.
    if (
      !g.currency &&
      !g.unit &&
      /^(%|percent\b)/i.test(quote.slice(match.index! + match[0].length))
    )
      continue;
    const negative = g.sign || g.postSign || (g.open && g.close);
    const dollars =
      (negative ? '-' : '') + g.amount.replaceAll(',', '') + (g.fraction ?? '');
    if (parseDollars(dollars) === cents) return true;
  }
  return false;
}

function supports(type: FieldType, value: string | number, quote: string) {
  if (type === 'string')
    return (
      typeof value === 'string' &&
      !!value.trim() &&
      words(quote).includes(words(value))
    );
  if (type === 'date')
    return typeof value === 'string' && includesDate(quote, value);
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (type === 'money') return includesMoney(quote, value);
  // PDF text often uses the mathematical minus (U+2212). Normalize only for
  // numeric comparison so the stored citation stays identical to the page.
  const text = quote.replaceAll('−', '-');
  const numbers =
    /(?<![\w.,])[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?!\d|[.,]\d)/g;
  for (const match of text.matchAll(numbers)) {
    const unit = text.slice(match.index + match[0].length);
    if (type === 'percent' && !/^\s*(?:%|percent\b)/i.test(unit)) continue;
    const num = Number(match[0].replaceAll(',', ''));
    if (num === value) return true;
  }
  return false;
}

export function validateEvidence(
  type: DocumentType,
  pages: string[],
  candidates: EvidenceCandidate[],
): ValidatedField[] {
  return catalog[type].map(({ field: fieldKey, type: kind }) => {
    const matching = candidates.filter(
      (candidate) => candidate.fieldKey === fieldKey,
    );
    const candidate = matching[0];
    const gap = (reason: string) => ({
      fieldKey,
      value: null,
      page: null,
      quote: null,
      reason,
    });
    if (!candidate) return gap(extractionMessages.fieldMissing);
    if (matching.length !== 1)
      return gap(extractionMessages.conflictingCandidates);
    if (candidate.value === null)
      return gap(candidate.reason?.trim() || extractionMessages.fieldMissing);
    const { page, quote, value } = candidate;
    if (
      !page ||
      !Number.isInteger(page) ||
      !quote?.trim() ||
      !pages[page - 1]?.includes(quote)
    ) {
      return gap(extractionMessages.quoteMissing);
    }
    if (!supports(kind, value, quote))
      return gap(extractionMessages.unsupportedValue);
    return { fieldKey, value, page, quote, reason: null };
  });
}
