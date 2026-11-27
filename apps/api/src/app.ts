import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import autoload from '@fastify/autoload'
import multipart from '@fastify/multipart'
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod'
import { registerErrorHandlers } from './errors.ts'
import { registerSwagger } from './plugins/swagger.ts'
import { MAX_UPLOAD_BODY_BYTES, multipartLimits } from './upload.ts'

export async function buildApp() {
  const api = Fastify({
    bodyLimit: MAX_UPLOAD_BODY_BYTES,
    logger: process.env.API_LOGGING === 'true',
  })
  api.setValidatorCompiler(validatorCompiler)
  api.setSerializerCompiler(serializerCompiler)
  registerErrorHandlers(api)

  await registerSwagger(api)
  await api.register(multipart, { limits: multipartLimits })
  await api.register(autoload, { dir: fileURLToPath(new URL('./routes/', import.meta.url)) })
  return api
}
