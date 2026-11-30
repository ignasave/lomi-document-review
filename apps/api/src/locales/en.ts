import { extractionMessages } from '@lomi/contracts/extraction-messages';

export const en = {
  ...extractionMessages,
  documentNotFound: 'Document was not found.',
  versionNotFound: 'Version was not found.',
  fieldNotFound: 'Field was not found.',
  invalidReview: 'The decision or correction does not match this field.',
  versionNotCurrent:
    'This version is read-only because a newer version was uploaded.',
  versionNotFailed: 'Only a failed version can be retried.',
  invalidRequest: 'Invalid request.',
  internalError: 'The request could not be completed.',
  routeNotFound: 'Route not found.',
  multipartRequired: 'Upload a PDF as multipart/form-data.',
  singleFileRequired: 'Supply exactly one file.',
  pdfRequired: 'The file must be a PDF.',
  fileTooLarge: 'Maximum PDF size is 10 MiB.',
  invalidPdfSignature: 'File is missing its PDF signature.',
  invalidFormField: 'Unexpected, repeated or truncated form field.',
  missingFile: 'A PDF file is required.',
  invalidDocumentType: 'Choose invoice, lease, or market_report.',
  untitledDocument: 'Untitled document',
};

export type ApiMessageKey = keyof typeof en;
export type ApiTranslate = (key: ApiMessageKey) => string;
