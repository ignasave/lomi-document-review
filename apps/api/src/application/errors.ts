type MissingResource =
  'DOCUMENT_NOT_FOUND' | 'VERSION_NOT_FOUND' | 'FIELD_NOT_FOUND';
export type ApplicationErrorCode =
  | MissingResource
  | 'INVALID_REVIEW'
  | 'VERSION_NOT_CURRENT'
  | 'VERSION_NOT_FAILED';

export class ApplicationError extends Error {
  readonly name = 'ApplicationError';

  constructor(
    readonly code: ApplicationErrorCode,
    readonly currentVersion?: number,
  ) {
    super(code);
  }
}

export function notFound(code: MissingResource): never {
  throw new ApplicationError(code);
}
