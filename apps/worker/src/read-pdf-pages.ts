import { extractText } from 'unpdf';
import { extractionMessages } from '@lomi/contracts/extraction-messages';
import { ExtractionError } from './errors.ts';

export async function readPdfPages(pdf: Uint8Array): Promise<string[]> {
  let pages: string[];
  try {
    const result = await extractText(new Uint8Array(pdf), {
      mergePages: false,
    });
    pages = result.text;
  } catch {
    throw new ExtractionError(
      'PDF_PARSE_FAILED',
      extractionMessages.pdfUnreadable,
    );
  }
  if (!pages.some((page) => page.trim())) {
    throw new ExtractionError(
      'NO_EXTRACTABLE_TEXT',
      extractionMessages.noExtractableText,
    );
  }
  return pages;
}
