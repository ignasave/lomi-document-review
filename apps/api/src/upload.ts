import type { FastifyRequest } from 'fastify';
import { basename } from 'node:path';
import {
  documentTypeSchema,
  type DocumentType,
} from '@lomi/contracts/document-type';
import { MAX_PDF_BYTES, pdfMediaTypes } from '@lomi/contracts/upload-limits';
import { ApiError } from './errors.ts';

export { MAX_PDF_BYTES };
// Allow room for the multipart envelope around a maximum-size PDF.
export const MAX_UPLOAD_BODY_BYTES = MAX_PDF_BYTES + 64 * 1024;
export const multipartLimits = {
  fileSize: MAX_PDF_BYTES + 1,
  files: 1,
  fields: 2,
  parts: 4,
  fieldSize: 4096,
};

interface PdfUpload {
  file: Buffer;
  title: string;
}

export function readUpload(
  request: FastifyRequest,
  create: true,
): Promise<PdfUpload & { type: DocumentType }>;
export function readUpload(
  request: FastifyRequest,
  create: false,
): Promise<PdfUpload>;
export async function readUpload(
  request: FastifyRequest,
  create: boolean,
): Promise<PdfUpload & { type?: DocumentType }> {
  if (!request.isMultipart())
    throw new ApiError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      request.t('multipartRequired'),
    );
  const fields = new Map<string, string>();
  let file: Buffer | undefined;
  let filename = '';
  for await (const part of request.parts()) {
    if (part.type === 'file') {
      if (part.fieldname !== 'file' || file)
        throw new ApiError(
          400,
          'INVALID_UPLOAD',
          request.t('singleFileRequired'),
        );
      if (!pdfMediaTypes.some((type) => type === part.mimetype))
        throw new ApiError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          request.t('pdfRequired'),
        );
      file = await part.toBuffer();
      if (file.length > MAX_PDF_BYTES || part.file.truncated)
        throw new ApiError(413, 'FILE_TOO_LARGE', request.t('fileTooLarge'));
      if (file.subarray(0, 5).toString('ascii') !== '%PDF-')
        throw new ApiError(
          415,
          'INVALID_PDF',
          request.t('invalidPdfSignature'),
        );
      filename = basename(part.filename.replaceAll('\\', '/')).trim();
    } else {
      if (
        !create ||
        !['type', 'title'].includes(part.fieldname) ||
        fields.has(part.fieldname) ||
        typeof part.value !== 'string' ||
        part.valueTruncated
      )
        throw new ApiError(
          400,
          'INVALID_UPLOAD',
          request.t('invalidFormField'),
        );
      fields.set(part.fieldname, part.value.trim());
    }
  }

  if (!file)
    throw new ApiError(400, 'INVALID_UPLOAD', request.t('missingFile'));
  const title =
    fields.get('title') || filename || request.t('untitledDocument');
  if (!create) return { file, title };
  const docType = documentTypeSchema.safeParse(fields.get('type'));
  if (!docType.success)
    throw new ApiError(
      400,
      'INVALID_DOCUMENT_TYPE',
      request.t('invalidDocumentType'),
    );
  return { file, title, type: docType.data };
}
