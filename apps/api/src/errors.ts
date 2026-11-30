import type { FastifyError, FastifyInstance } from 'fastify';
import { apiErrorBodySchema } from '@lomi/contracts/api-error-body';
import type {
  ApplicationError,
  ApplicationErrorCode,
} from './application/errors.ts';
import type { ApiMessageKey } from './locales/en.ts';

export const errors = {
  400: apiErrorBodySchema,
  404: apiErrorBodySchema,
  500: apiErrorBodySchema,
};

export class ApiError extends Error {
  readonly name = 'ApiError';

  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const applicationErrors = {
  DOCUMENT_NOT_FOUND: {
    status: 404,
    code: 'NOT_FOUND',
    message: 'documentNotFound',
  },
  VERSION_NOT_FOUND: {
    status: 404,
    code: 'NOT_FOUND',
    message: 'versionNotFound',
  },
  FIELD_NOT_FOUND: { status: 404, code: 'NOT_FOUND', message: 'fieldNotFound' },
  INVALID_REVIEW: {
    status: 400,
    code: 'INVALID_REVIEW',
    message: 'invalidReview',
  },
  VERSION_NOT_CURRENT: {
    status: 409,
    code: 'VERSION_NOT_CURRENT',
    message: 'versionNotCurrent',
  },
  VERSION_NOT_FAILED: {
    status: 409,
    code: 'VERSION_NOT_FAILED',
    message: 'versionNotFailed',
  },
} satisfies Record<
  ApplicationErrorCode,
  { status: number; code: string; message: ApiMessageKey }
>;

// Autoload can resolve a separate module instance from the app's entry point.
function isApplicationError(
  error: FastifyError,
): error is FastifyError & ApplicationError {
  return (
    error.name === 'ApplicationError' &&
    Object.hasOwn(applicationErrors, error.code)
  );
}

export function registerErrorHandlers(
  api: FastifyInstance,
  errorForLog: (error: Error) => Error,
) {
  api.setErrorHandler<FastifyError>((error, request, reply) => {
    const requestId = request.id;
    if (isApplicationError(error)) {
      const { status, code, message } = applicationErrors[error.code];
      return reply.code(status).send({
        code,
        message: request.t(message),
        requestId,
        ...(error.currentVersion === undefined
          ? {}
          : { currentVersion: error.currentVersion }),
      });
    }
    if (error.name === 'ApiError' && error.statusCode) {
      return reply
        .code(error.statusCode)
        .send({ code: error.code, message: error.message, requestId });
    }
    if (error.statusCode === 413) {
      return reply.code(413).send({
        code: 'FILE_TOO_LARGE',
        message: request.t('fileTooLarge'),
        requestId,
      });
    }
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({
        code: error.code ?? 'INVALID_REQUEST',
        message: request.t('invalidRequest'),
        requestId,
      });
    }
    request.log.error({ err: errorForLog(error) }, 'Request failed');
    return reply.code(500).send({
      code: 'INTERNAL_ERROR',
      message: request.t('internalError'),
      requestId,
    });
  });
  api.setNotFoundHandler((request, reply) =>
    reply.code(404).send({
      code: 'NOT_FOUND',
      message: request.t('routeNotFound'),
      requestId: request.id,
    }),
  );
}
