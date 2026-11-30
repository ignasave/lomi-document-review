import type { FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

export async function registerSwagger(api: FastifyInstance) {
  await api.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Lomi Document Review',
        version: '1.0.0',
        description:
          'Use Accept-Language to request a language for API messages. English (en) is currently available and is the fallback. Content-Language identifies the language used in the response.',
      },
    },
    transform: jsonSchemaTransform,
  });
  await api.register(swaggerUi, { routePrefix: '/docs' });
}
