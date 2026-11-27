export type ApplicationErrorCode = 'NOT_FOUND' | 'INVALID_REVIEW' | 'VERSION_NOT_CURRENT' | 'VERSION_NOT_FAILED'

export class ApplicationError extends Error {
  readonly name = 'ApplicationError'

  constructor(
    readonly code: ApplicationErrorCode,
    message: string,
    readonly currentVersion?: number,
  ) {
    super(message)
  }
}

export function notFound(resource: 'Document' | 'Version' | 'Field'): never {
  throw new ApplicationError('NOT_FOUND', resource + ' was not found.')
}
