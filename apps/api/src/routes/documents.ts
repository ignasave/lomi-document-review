import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { apiErrorBodySchema } from '@lomi/contracts/api-error-body';
import { documentDetailSchema } from '@lomi/contracts/document-detail';
import { documentSummarySchema } from '@lomi/contracts/document-summary';
import { extractionStatusSchema } from '@lomi/contracts/extraction-status';
import { reviewProgressSchema } from '@lomi/contracts/review-progress';
import { uploadAcceptedSchema } from '@lomi/contracts/upload-accepted';
import type { DocumentService } from '../application/documents.ts';
import type { DocumentQueries } from '../application/document-queries.ts';
import { notFound } from '../application/errors.ts';
import { presentDocumentDetail } from '../presenters/document-detail.ts';
import { errors } from '../errors.ts';
import { uploadSchemaTransform } from '../schemas/upload.ts';
import { readUpload } from '../upload.ts';

const docParams = z.object({ id: z.string().min(1) });
const versionParams = docParams.extend({
  version: z.coerce.number().int().positive().max(2147483647),
});
const uploadErrors = {
  ...errors,
  413: apiErrorBodySchema,
  415: apiErrorBodySchema,
};

export interface DocumentRoutesOptions {
  documents: DocumentService;
  documentQueries: DocumentQueries;
}

const documentRoutes: FastifyPluginAsyncZod<DocumentRoutesOptions> = async (
  api,
  { documents, documentQueries },
) => {
  api.post(
    '/documents',
    {
      config: { swaggerTransform: uploadSchemaTransform('document') },
      schema: {
        summary: 'Upload a PDF',
        consumes: ['multipart/form-data'],
        response: { 202: uploadAcceptedSchema, ...uploadErrors },
      },
    },
    async (req, reply) =>
      reply
        .code(202)
        .send(await documents.createDocument(await readUpload(req, true))),
  );
  api.post(
    '/documents/:id/versions',
    {
      config: { swaggerTransform: uploadSchemaTransform('version') },
      schema: {
        summary: 'Upload a new version',
        params: docParams,
        consumes: ['multipart/form-data'],
        response: { 202: uploadAcceptedSchema, ...uploadErrors },
      },
    },
    async (req, reply) =>
      reply
        .code(202)
        .send(
          await documents.appendVersion(
            req.params.id,
            (await readUpload(req, false)).file,
          ),
        ),
  );
  api.post(
    '/documents/:id/versions/:version/retry',
    {
      schema: {
        summary: 'Retry a failed extraction',
        params: versionParams,
        response: {
          202: uploadAcceptedSchema,
          ...errors,
          409: apiErrorBodySchema,
        },
      },
    },
    async (req, reply) =>
      reply
        .code(202)
        .send(await documents.retryVersion(req.params.id, req.params.version)),
  );
  api.get(
    '/documents',
    {
      schema: {
        summary: 'List documents and review progress',
        response: {
          200: z.array(documentSummarySchema),
          500: apiErrorBodySchema,
        },
      },
    },
    async () => documentQueries.listDocuments(),
  );
  api.get(
    '/documents/:id',
    {
      schema: {
        summary: 'Read the current version',
        params: docParams,
        response: { 200: documentDetailSchema, ...errors },
      },
    },
    async (req) =>
      presentDocumentDetail(
        (await documentQueries.readDetail(req.params.id)) ??
          notFound('DOCUMENT_NOT_FOUND'),
        req.t,
      ),
  );
  api.get(
    '/documents/:id/versions/:version',
    {
      schema: {
        summary: 'Read a specific version',
        params: versionParams,
        response: { 200: documentDetailSchema, ...errors },
      },
    },
    async (req) =>
      presentDocumentDetail(
        (await documentQueries.readDetail(req.params.id, req.params.version)) ??
          notFound('VERSION_NOT_FOUND'),
        req.t,
      ),
  );
  api.get(
    '/documents/:id/progress',
    {
      schema: {
        summary: 'Read current review counts',
        params: docParams,
        response: {
          200: reviewProgressSchema.extend({
            version: z.number().int().positive(),
            status: extractionStatusSchema,
          }),
          ...errors,
        },
      },
    },
    async (req) =>
      (await documentQueries.readProgress(req.params.id)) ??
      notFound('DOCUMENT_NOT_FOUND'),
  );
};

export default documentRoutes;
