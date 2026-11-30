import type { SwaggerTransform } from '@fastify/swagger';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import { documentTypeValues } from '@lomi/contracts/document-type';

// Multipart bodies are validated while streaming. Describe their wire format for Swagger.
export function uploadSchemaTransform(
  upload: 'document' | 'version',
): SwaggerTransform {
  return (args) => {
    const { schema, url } = jsonSchemaTransform(args);
    const file = { type: 'string', format: 'binary' };
    const body =
      upload === 'document'
        ? {
            type: 'object',
            required: ['type', 'file'],
            properties: {
              file,
              type: { type: 'string', enum: documentTypeValues },
              title: { type: 'string' },
            },
          }
        : { type: 'object', required: ['file'], properties: { file } };
    return { schema: { ...schema, body }, url };
  };
}
