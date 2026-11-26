import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import autoload from '@fastify/autoload'
import multipart from '@fastify/multipart'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import { jsonSchemaTransform, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod'
import { documentTypeValues } from '@lomi/contracts/document-type'
import { ApiError } from './errors.js'
import { MAX_PDF_BYTES } from './upload.js'

export async function buildApp() {
  const api = Fastify({
    bodyLimit: MAX_PDF_BYTES + 65536,
    logger: process.env.API_LOGGING === 'true',
  })
  api.setValidatorCompiler(validatorCompiler)
  api.setSerializerCompiler(serializerCompiler)
  api.setErrorHandler((failure, request, reply) => {
    if (failure instanceof ApiError) {
      return reply.code(failure.statusCode).send({
        code: failure.code,
        message: failure.message,
        requestId: request.id,
        ...(failure.currentVersion ? { currentVersion: failure.currentVersion } : {}),
      })
    }
    const err = failure as { statusCode?: number; code?: string; validation?: unknown }
    const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500
    if (status === 500) request.log.error({ err: failure }, 'Request failed')
    const code =
      status === 413
        ? 'FILE_TOO_LARGE'
        : status === 500
          ? 'INTERNAL_ERROR'
          : (err.code ?? 'INVALID_REQUEST')
    const message =
      status === 413
        ? 'Maximum PDF size is 10 MiB.'
        : status === 500
          ? 'The request could not be completed.'
          : 'Invalid request.'
    return reply.code(status).send({ code, message, requestId: request.id })
  })
  api.setNotFoundHandler((request, reply) =>
    reply.code(404).send({ code: 'NOT_FOUND', message: 'Route not found.', requestId: request.id }),
  )
  await api.register(swagger, {
    openapi: { openapi: '3.0.3', info: { title: 'Lomi Document Review', version: '1.0.0' } },
    transform(args) {
      const transformed = jsonSchemaTransform(args)
      // Streaming multipart is validated as the bytes arrive. Document the wire representation separately.
      if (args.schema.consumes?.includes('multipart/form-data')) {
        const isNew = args.url === '/documents'
        Object.assign(transformed.schema, {
          body: {
            type: 'object',
            required: isNew ? ['type', 'file'] : ['file'],
            properties: {
              file: { type: 'string', format: 'binary' },
              ...(isNew
                ? { type: { type: 'string', enum: documentTypeValues }, title: { type: 'string' } }
                : {}),
            },
          },
        })
      }
      return transformed
    },
  })
  await api.register(swaggerUi, { routePrefix: '/docs' })
  await api.register(multipart, {
    limits: { fileSize: MAX_PDF_BYTES + 1, files: 1, fields: 2, parts: 4, fieldSize: 4096 },
  })
  await api.register(autoload, {
    dir: fileURLToPath(new URL('./routes/', import.meta.url)),
  })
  return api
}
