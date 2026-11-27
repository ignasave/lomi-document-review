import type { FastifyRequest } from 'fastify'
import { basename } from 'node:path'
import { documentTypeSchema, type DocumentType } from '@lomi/contracts/document-type'
import { ApiError } from './errors.js'

export const MAX_PDF_BYTES = 10 * 1024 * 1024
// Allow room for the multipart envelope around a maximum-size PDF.
export const MAX_UPLOAD_BODY_BYTES = MAX_PDF_BYTES + 64 * 1024
export const multipartLimits = {
  fileSize: MAX_PDF_BYTES + 1,
  files: 1,
  fields: 2,
  parts: 4,
  fieldSize: 4096,
}

export interface PdfUpload {
  file: Buffer
  title: string
}

export function readUpload(
  request: FastifyRequest,
  create: true,
): Promise<PdfUpload & { type: DocumentType }>
export function readUpload(request: FastifyRequest, create: false): Promise<PdfUpload>
export async function readUpload(
  request: FastifyRequest,
  create: boolean,
): Promise<PdfUpload & { type?: DocumentType }> {
  if (!request.isMultipart())
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Upload a PDF as multipart/form-data.')
  const fields = new Map<string, string>()
  let file: Buffer | undefined
  let filename = ''
  for await (const part of request.parts()) {
    if (part.type === 'file') {
      if (part.fieldname !== 'file' || file)
        throw new ApiError(400, 'INVALID_UPLOAD', 'Supply exactly one file.')
      if (!['application/pdf', 'application/octet-stream'].includes(part.mimetype))
        throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'The file must be a PDF.')
      file = await part.toBuffer()
      if (file.length > MAX_PDF_BYTES || part.file.truncated)
        throw new ApiError(413, 'FILE_TOO_LARGE', 'Maximum PDF size is 10 MiB.')
      if (file.subarray(0, 5).toString('ascii') !== '%PDF-')
        throw new ApiError(415, 'INVALID_PDF', 'File is missing its PDF signature.')
      filename = basename(part.filename.replaceAll('\\', '/')).trim()
    } else {
      if (
        !create ||
        !['type', 'title'].includes(part.fieldname) ||
        fields.has(part.fieldname) ||
        typeof part.value !== 'string' ||
        part.valueTruncated
      )
        throw new ApiError(400, 'INVALID_UPLOAD', 'Unexpected, repeated or truncated form field.')
      fields.set(part.fieldname, part.value.trim())
    }
  }

  if (!file) throw new ApiError(400, 'INVALID_UPLOAD', 'A PDF file is required.')
  const title = fields.get('title') || filename || 'Untitled document'
  if (!create) return { file, title }
  const docType = documentTypeSchema.safeParse(fields.get('type'))
  if (!docType.success)
    throw new ApiError(400, 'INVALID_DOCUMENT_TYPE', 'Choose invoice, lease, or market_report.')
  return { file, title, type: docType.data }
}
