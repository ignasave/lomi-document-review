import type { FastifyError, FastifyInstance } from 'fastify'
import { apiErrorBodySchema } from '@lomi/contracts/api-error-body'
import type { ApplicationError, ApplicationErrorCode } from './application/errors.ts'

export const errors = { 400: apiErrorBodySchema, 404: apiErrorBodySchema, 500: apiErrorBodySchema }

export class ApiError extends Error {
  readonly name = 'ApiError'

  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

const applicationStatus = {
  NOT_FOUND: 404,
  INVALID_REVIEW: 400,
  VERSION_NOT_CURRENT: 409,
  VERSION_NOT_FAILED: 409,
} satisfies Record<ApplicationErrorCode, number>

// Autoload can resolve a separate module instance from the app's entry point.
function isApplicationError(error: FastifyError): error is FastifyError & ApplicationError {
  return error.name === 'ApplicationError' && Object.hasOwn(applicationStatus, error.code)
}

export function registerErrorHandlers(api: FastifyInstance, errorForLog: (error: Error) => Error) {
  api.setErrorHandler<FastifyError>((error, request, reply) => {
    const requestId = request.id
    if (isApplicationError(error)) {
      return reply.code(applicationStatus[error.code]).send({
        code: error.code,
        message: error.message,
        requestId,
        ...(error.currentVersion === undefined ? {} : { currentVersion: error.currentVersion }),
      })
    }
    if (error.name === 'ApiError' && error.statusCode) {
      return reply.code(error.statusCode).send({ code: error.code, message: error.message, requestId })
    }
    if (error.statusCode === 413) {
      return reply.code(413).send({
        code: 'FILE_TOO_LARGE',
        message: 'Maximum PDF size is 10 MiB.',
        requestId,
      })
    }
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({
        code: error.code ?? 'INVALID_REQUEST',
        message: 'Invalid request.',
        requestId,
      })
    }
    request.log.error({ err: errorForLog(error) }, 'Request failed')
    return reply.code(500).send({
      code: 'INTERNAL_ERROR',
      message: 'The request could not be completed.',
      requestId,
    })
  })
  api.setNotFoundHandler((request, reply) =>
    reply.code(404).send({ code: 'NOT_FOUND', message: 'Route not found.', requestId: request.id }),
  )
}
