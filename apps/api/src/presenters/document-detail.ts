import type { DocumentDetail } from '@lomi/contracts/document-detail';
import { extractionMessages } from '@lomi/contracts/extraction-messages';
import type { ApiTranslate } from '../locales/en.ts';

// Existing worker records contain diagnostic text, and several variants share an error code.
const keysByMessage = new Map<string, keyof typeof extractionMessages>(
  (Object.keys(extractionMessages) as (keyof typeof extractionMessages)[]).map(
    (key) => [extractionMessages[key], key] as const,
  ),
);

export function presentDocumentDetail(
  detail: DocumentDetail,
  t: ApiTranslate,
): DocumentDetail {
  function localize(message: string) {
    const key = keysByMessage.get(message);
    return key ? t(key) : message;
  }
  return {
    ...detail,
    error: detail.error && {
      ...detail.error,
      message: localize(detail.error.message),
    },
    fields: detail.fields.map((field) =>
      field.gapReason
        ? { ...field, gapReason: localize(field.gapReason) }
        : field,
    ),
  };
}
