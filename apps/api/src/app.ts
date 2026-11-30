import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import autoload from '@fastify/autoload';
import multipart from '@fastify/multipart';
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { sanitizeDatabaseError } from '@lomi/db/errors';
import { createApiServices } from './composition.ts';
import { registerErrorHandlers } from './errors.ts';
import { registerI18n } from './plugins/i18n.ts';
import { registerSwagger } from './plugins/swagger.ts';
import type { DocumentRoutesOptions } from './routes/documents.ts';
import type { ReviewRoutesOptions } from './routes/reviews.ts';
import { MAX_UPLOAD_BODY_BYTES, multipartLimits } from './upload.ts';

export async function buildApp(
  services: DocumentRoutesOptions & ReviewRoutesOptions = createApiServices(),
) {
  const api = Fastify({
    bodyLimit: MAX_UPLOAD_BODY_BYTES,
    logger: process.env.API_LOGGING === 'true',
  });
  api.setValidatorCompiler(validatorCompiler);
  api.setSerializerCompiler(serializerCompiler);
  await registerI18n(api);
  registerErrorHandlers(api, sanitizeDatabaseError);

  await registerSwagger(api);
  await api.register(multipart, { limits: multipartLimits });
  await api.register(autoload, {
    dir: fileURLToPath(new URL('./routes/', import.meta.url)),
    options: services,
  });
  return api;
}
