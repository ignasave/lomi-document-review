// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { DocumentDetail } from '@lomi/contracts/document-detail'
import { App } from '../src/App'

const queued: DocumentDetail = {
  id: 'uploaded',
  title: 'Office lease',
  type: 'lease',
  status: 'queued',
  version: 1,
  extractionSource: null,
  versions: [1],
  pages: [],
  fields: [],
  error: null,
  retryable: false,
}

function openPage(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

// jsdom supplies the dialog element but does not implement the two native methods.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
afterAll(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
})

it('validates a new PDF upload, sends its chosen type, and opens the queued document', async () => {
  let received: FormData | undefined
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/documents' && init?.method === 'POST') {
        received = init.body as FormData
        return Response.json({ documentId: queued.id, version: 1, status: 'queued' }, { status: 202 })
      }
      return Response.json(path === '/api/documents' ? [] : queued)
    }),
  )
  openPage('/')
  fireEvent.click(await screen.findByRole('button', { name: 'Upload document' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Upload document' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Upload PDF' }))
  expect(dialog.getByRole('alert').textContent).toContain('Choose a PDF')
  const fileInput = dialog.getByLabelText('PDF file')
  const tooLarge = new File(['pdf'], 'large.pdf', { type: 'application/pdf' })
  Object.defineProperty(tooLarge, 'size', { value: 10 * 1024 * 1024 + 1 })
  fireEvent.change(fileInput, { target: { files: { item: () => tooLarge } } })
  expect(dialog.getByRole('alert').textContent).toContain('10 MiB')
  const pdf = new File(['%PDF-1.7'], 'lease.pdf', { type: 'application/pdf' })
  fireEvent.drop(fileInput.parentElement!, { dataTransfer: { files: { item: () => pdf } } })
  fireEvent.change(dialog.getByLabelText('Document type'), { target: { value: 'lease' } })
  fireEvent.click(dialog.getByRole('button', { name: 'Upload PDF' }))
  expect(await screen.findByRole('heading', { name: 'Queued for extraction' })).toBeTruthy()
  expect(received?.get('type')).toBe('lease')
  expect((received?.get('file') as File).name).toBe('lease.pdf')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('shows the failure, surfaces a failed retry, then refreshes a successfully requeued extraction', async () => {
  let retries = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        expect(path).toBe('/api/documents/uploaded/versions/1/retry')
        if (++retries === 1) return new Response('Unavailable', { status: 503 })
        return Response.json({ documentId: 'uploaded', version: 1, status: 'queued' })
      }
      return Response.json(
        retries < 2
          ? {
              ...queued,
              status: 'failed',
              error: { code: 'PDF_PARSE_FAILED', message: 'PDF was unreadable.' },
              retryable: true,
            }
          : queued,
      )
    }),
  )
  openPage('/documents/uploaded')
  expect(await screen.findByText('PDF was unreadable.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Retry extraction' }))
  expect((await screen.findByRole('alert')).textContent).toContain('HTTP 503')
  fireEvent.click(screen.getByRole('button', { name: 'Retry extraction' }))
  expect(await screen.findByRole('heading', { name: 'Queued for extraction' })).toBeTruthy()
  expect(retries).toBe(2)
})
