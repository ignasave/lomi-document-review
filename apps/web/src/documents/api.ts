import { apiErrorBodySchema } from '@lomi/contracts/api-error-body'
import { documentDetailSchema } from '@lomi/contracts/document-detail'
import { documentSummarySchema } from '@lomi/contracts/document-summary'
import type { DocumentType } from '@lomi/contracts/document-type'
import type { ReviewInput } from '@lomi/contracts/review-input'
import { reviewResultSchema } from '@lomi/contracts/review-result'
import { uploadAcceptedSchema } from '@lomi/contracts/upload-accepted'
import { z } from 'zod'

export class RequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly requestId?: string,
    public readonly currentVersion?: number,
  ) {
    super(message)
  }
}

async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
  const res = await fetch('/api' + path, init)
  if (!res.ok) {
    const parsed = apiErrorBodySchema.safeParse(await res.json().catch(() => null))
    if (parsed.success) {
      const { message, code, requestId, currentVersion } = parsed.data
      throw new RequestError(message, res.status, code, requestId, currentVersion)
    }
    throw new RequestError(`The server returned HTTP ${res.status}.`, res.status)
  }
  return schema.parse(await res.json())
}

export function documentPath(id: string) {
  return '/documents/' + encodeURIComponent(id)
}

export const api = {
  list: (signal?: AbortSignal) => request('/documents', documentSummarySchema.array(), { signal }),
  current: (id: string, signal?: AbortSignal) =>
    request(documentPath(id), documentDetailSchema, { signal }),
  version: (id: string, v: number, signal?: AbortSignal) =>
    request(documentPath(id) + '/versions/' + v, documentDetailSchema, { signal }),
  review: (id: string, body: ReviewInput) =>
    request('/values/' + encodeURIComponent(id) + '/review', reviewResultSchema, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  retry: (id: string, v: number) =>
    request(documentPath(id) + '/versions/' + v + '/retry', uploadAcceptedSchema, { method: 'POST' }),
  upload: (file: File, target: { type: DocumentType } | { id: string }) => {
    const data = new FormData()
    if ('type' in target) data.append('type', target.type)
    data.append('file', file)
    const path = 'id' in target ? documentPath(target.id) + '/versions' : '/documents'
    return request(path, uploadAcceptedSchema, { method: 'POST', body: data })
  },
}
