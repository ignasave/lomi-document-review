import { extractText } from 'unpdf'
import { ExtractionError } from './errors.js'

export async function readPdfPages(pdf: Uint8Array): Promise<string[]> {
  let pages: string[]
  try {
    const result = await extractText(new Uint8Array(pdf), { mergePages: false })
    pages = result.text
  } catch {
    throw new ExtractionError('PDF_PARSE_FAILED', 'This PDF could not be read.')
  }
  if (!pages.some((page) => page.trim())) {
    throw new ExtractionError('NO_EXTRACTABLE_TEXT', 'This PDF has no extractable text.')
  }
  return pages
}
