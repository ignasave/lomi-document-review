// The worker persists these diagnostics. The API recognizes existing rows by their original text.
export const extractionMessages = {
  pdfUnreadable: 'This PDF could not be read.',
  noExtractableText: 'This PDF has no extractable text.',
  attemptExpired: 'The extraction worker stopped responding.',
  attemptSuperseded: 'The extraction attempt is no longer current.',
  providerNotConfigured: 'The extraction worker needs an OpenAI project key.',
  providerUnavailable:
    'The extraction provider could not complete this request.',
  modelIncomplete: 'The provider returned an incomplete response.',
  modelRefused: 'The provider declined extraction.',
  modelOutputInvalid: 'The provider returned invalid structured data.',
  modelOutputMissing: 'The provider returned no structured output.',
  modelOutputUnreadable: 'The provider response could not be parsed.',
  fieldMissing: 'The field was not found in this version.',
  conflictingCandidates:
    'The model returned conflicting candidates for this field.',
  quoteMissing: 'The quoted passage does not occur on the cited page.',
  unsupportedValue: 'The cited passage does not support the extracted value.',
} as const;
