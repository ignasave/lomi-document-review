import type { FastifyError, FastifyInstance } from 'fastify'
import { apiErrorBodySchema } from '@lomi/contracts/api-error-body'
import { sanitizeDatabaseError } from '@lomi/db/errors'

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

export function registerErrorHandlers(api: FastifyInstance) {
  api.setErrorHandler<FastifyError>((error, request, reply) => {
    const requestId = request.id
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send({
        code: error.code,
        message: error.message,
        requestId,
        ...(error.currentVersion ? { currentVersion: error.currentVersion } : {}),
      })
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
    request.log.error({ err: sanitizeDatabaseError(error) }, 'Request failed')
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
