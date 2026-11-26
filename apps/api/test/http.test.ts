import { describe, expect, it, beforeAll, afterAll } from 'vitest'
import { buildApp } from '../src/app.js'

describe('published API contract', () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  beforeAll(async () => {
    app = await buildApp()
  })
  afterAll(async () => {
    await app.close()
  })

  it('serves Swagger UI and the real multipart and review shapes', async () => {
    expect((await app.inject('/docs/')).statusCode).toBe(200)
    const response = await app.inject('/docs/json')
    expect(response.statusCode).toBe(200)
    const { paths } = response.json()
    expect(paths['/documents'].post.requestBody.content['multipart/form-data'].schema).toMatchObject({
      type: 'object',
      required: ['type', 'file'],
      properties: { file: { type: 'string', format: 'binary' } },
    })
    for (const [route, method] of [
      ['/documents', 'get'],
      ['/documents/{id}', 'get'],
      ['/documents/{id}/versions/{version}', 'get'],
      ['/documents/{id}/progress', 'get'],
      ['/documents/{id}/versions', 'post'],
      ['/documents/{id}/versions/{version}/retry', 'post'],
      ['/values/{id}/review', 'post'],
    ] as const)
      expect(paths[route][method]).toBeDefined()
    expect(paths['/values/{id}/review'].post.responses['409']).toBeDefined()
  })

  it('rejects invalid requests before a SQL query is needed', async () => {
    for (const [method, url, payload, status] of [
      ['POST', '/documents', {}, 415],
      ['GET', '/documents/example/versions/0', undefined, 400],
      ['POST', '/values/not-a-uuid/review', { action: 'approve' }, 400],
      ['GET', '/missing', undefined, 404],
    ] as const) {
      const reply = await app.inject({ method, url, payload })
      expect(reply.statusCode).toBe(status)
      expect(reply.json()).toMatchObject({
        code: expect.any(String),
        message: expect.any(String),
        requestId: expect.any(String),
      })
    }
  })
})
