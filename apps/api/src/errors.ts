import { apiErrorBodySchema } from '@lomi/contracts/api-error-body'

export const errors = { 400: apiErrorBodySchema, 404: apiErrorBodySchema, 500: apiErrorBodySchema }

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly currentVersion?: number,
  ) {
    super(message)
  }
}

export function notFound(resource: string): never {
  throw new ApiError(404, 'NOT_FOUND', resource + ' was not found.')
}
