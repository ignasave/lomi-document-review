import type { DocumentType } from '@lomi/contracts/document-type'
import type { EvidenceCandidate } from '@lomi/contracts/evidence-candidate'
import type { ValidatedField } from '@lomi/contracts/validated-field'
import { catalog, type FieldType } from './catalog.ts'

const words = (s: string) => s.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ')
const months = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

function includesDate(quote: string, value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false
  if (quote.includes(value)) return true
  const month = months[date.getUTCMonth()]
  const m = date.getUTCMonth() + 1
  const d = date.getUTCDate()
  const y = date.getUTCFullYear()
  return (
    new RegExp(
      `\\b(?:${month}|${month.slice(0, 3)}\\.?)\\s+0?${d}(?:st|nd|rd|th)?[,]?\\s+${y}\\b`,
      'i',
    ).test(quote) || new RegExp(`\\b0?${m}/0?${d}/${y}\\b`).test(quote)
  )
}

function includesMoney(quote: string, cents: number): boolean {
  if (!Number.isSafeInteger(cents)) return false
  const amounts =
    /(?<![\w.,])(?<open>\()?\s*(?<sign>[-−])?\s*(?<currency>[$€£¥]|USD\b|EUR\b|GBP\b)?\s*(?<postSign>[-−])?(?<amount>\d{1,3}(?:,\d{3})+|\d+)(?<fraction>\.\d{1,2})?(?!\d|[.,]\d)\s*(?<unit>dollars?\b|euros?\b|pounds?\b|USD\b|EUR\b|GBP\b)?\s*(?<close>\))?/giu
  for (const match of quote.matchAll(amounts)) {
    const g = match.groups!
    if (!g.currency && !g.unit && !g.fraction) continue
    // A decimal percentage is not a bare monetary amount.
    if (!g.currency && !g.unit && /^(%|percent\b)/i.test(quote.slice(match.index! + match[0].length)))
      continue
    const units = Number(g.amount.replaceAll(',', ''))
    const fraction = Number((g.fraction ?? '').slice(1).padEnd(2, '0'))
    const amount = (units * 100 + fraction) * (g.sign || g.postSign || (g.open && g.close) ? -1 : 1)
    if (amount === cents) return true
  }
  return false
}

function supports(type: FieldType, value: string | number, quote: string) {
  if (type === 'string')
    return typeof value === 'string' && !!value.trim() && words(quote).includes(words(value))
  if (type === 'date') return typeof value === 'string' && includesDate(quote, value)
  if (typeof value !== 'number' || !Number.isFinite(value)) return false
  if (type === 'money') return includesMoney(quote, value)
  // PDF text often uses the mathematical minus (U+2212). Normalize only for
  // numeric comparison so the stored citation stays identical to the page.
  const text = quote.replaceAll('−', '-')
  const numbers = /(?<![\w.,])[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?!\d|[.,]\d)/g
  for (const match of text.matchAll(numbers)) {
    const unit = text.slice(match.index + match[0].length)
    if (type === 'percent' && !/^\s*(?:%|percent\b)/i.test(unit)) continue
    const num = Number(match[0].replaceAll(',', ''))
    if (num === value) return true
  }
  return false
}

export function validateEvidence(
  type: DocumentType,
  pages: string[],
  candidates: EvidenceCandidate[],
): ValidatedField[] {
  return catalog[type].map(({ field: fieldKey, type: kind }) => {
    const matching = candidates.filter((candidate) => candidate.fieldKey === fieldKey)
    const candidate = matching[0]
    const gap = (reason: string) => ({ fieldKey, value: null, page: null, quote: null, reason })
    if (!candidate) return gap('The field was not found in this version.')
    if (matching.length !== 1) return gap('The model returned conflicting candidates for this field.')
    if (candidate.value === null)
      return gap(candidate.reason?.trim() || 'The field was not found in this version.')
    const { page, quote, value } = candidate
    if (!page || !Number.isInteger(page) || !quote?.trim() || !pages[page - 1]?.includes(quote)) {
      return gap('The quoted passage does not occur on the cited page.')
    }
    if (!supports(kind, value, quote))
      return gap('The cited passage does not support the extracted value.')
    return { fieldKey, value, page, quote, reason: null }
  })
}
