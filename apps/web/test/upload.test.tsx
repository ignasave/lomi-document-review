// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { DocumentDetail } from '@lomi/contracts/document-detail';
import { App } from '../src/App';

const queued: DocumentDetail = {
  id: 'uploaded',
  title: 'Office lease',
  type: 'lease',
  status: 'queued',
  version: 1,
  extractionSource: null,
  versions: [1],
  reviewableVersion: null,
  pages: [],
  fields: [],
  error: null,
  retryable: false,
};

function openPage(
  path: string,
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  }),
) {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// jsdom supplies the dialog element but does not implement the two native methods.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
afterAll(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

it('validates a new PDF upload, sends its chosen type, and opens the queued document', async () => {
  let received: FormData | undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/documents' && init?.method === 'POST') {
        received = init.body as FormData;
        return Response.json(
          { documentId: queued.id, version: 1, status: 'queued' },
          { status: 202 },
        );
      }
      return Response.json(path === '/api/documents' ? [] : queued);
    }),
  );
  openPage('/');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Upload document' }),
  );
  const dialog = within(
    screen.getByRole('dialog', { name: 'Upload document' }),
  );
  fireEvent.click(dialog.getByRole('button', { name: 'Upload PDF' }));
  expect(await dialog.findByText('Choose a PDF to upload.')).toBeTruthy();
  const fileInput = dialog.getByLabelText('PDF file');
  const tooLarge = new File(['pdf'], 'large.pdf', { type: 'application/pdf' });
  Object.defineProperty(tooLarge, 'size', { value: 10 * 1024 * 1024 + 1 });
  fireEvent.change(fileInput, { target: { files: { item: () => tooLarge } } });
  expect(
    await dialog.findByText('Choose a PDF smaller than or equal to 10 MiB.'),
  ).toBeTruthy();
  const textFile = new File(['text'], 'lease.txt', { type: 'text/plain' });
  fireEvent.drop(fileInput.parentElement!, {
    dataTransfer: { files: { item: () => textFile } },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Upload PDF' }));
  expect(
    await dialog.findByText('The selected file must be a PDF.'),
  ).toBeTruthy();
  expect(fileInput.getAttribute('aria-invalid')).toBe('true');
  expect(received).toBeUndefined();
  const pdf = new File(['%PDF-1.7'], 'lease.pdf', { type: 'application/pdf' });
  fireEvent.drop(fileInput.parentElement!, {
    dataTransfer: { files: { item: () => pdf } },
  });
  await waitFor(() => expect(dialog.queryByRole('alert')).toBeNull());
  fireEvent.change(dialog.getByLabelText('Document type'), {
    target: { value: 'lease' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Upload PDF' }));
  expect(
    await screen.findByRole('heading', { name: 'Queued for extraction' }),
  ).toBeTruthy();
  expect(received?.get('type')).toBe('lease');
  expect((received?.get('file') as File).name).toBe('lease.pdf');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('sends one version per submission and keeps the selected PDF for retry after a failed upload', async () => {
  let finishFirstAttempt!: (response: Response) => void;
  const firstAttempt = new Promise<Response>((resolve) => {
    finishFirstAttempt = resolve;
  });
  const uploads: FormData[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        expect(path).toBe('/api/documents/uploaded/versions');
        uploads.push(init.body as FormData);
        if (uploads.length === 1) return firstAttempt;
        return Response.json(
          { documentId: queued.id, version: 2, status: 'queued' },
          { status: 202 },
        );
      }
      return Response.json(queued);
    }),
  );
  openPage('/documents/uploaded');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Upload new version' }),
  );
  const dialog = within(screen.getByRole('dialog'));
  const pdf = new File(['%PDF-1.7'], 'updated.pdf', {
    type: 'application/octet-stream',
  });
  fireEvent.change(dialog.getByLabelText('PDF file'), {
    target: { files: { item: () => pdf } },
  });
  const submit = dialog.getByRole('button', { name: 'Upload PDF' });
  fireEvent.click(submit);
  fireEvent.click(submit);
  await dialog.findByRole('button', { name: 'Uploading…' });
  expect(uploads).toHaveLength(1);
  finishFirstAttempt(new Response(null, { status: 503 }));
  expect((await dialog.findByRole('alert')).textContent).toContain('HTTP 503');
  fireEvent.click(dialog.getByRole('button', { name: 'Upload PDF' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(uploads).toHaveLength(2);
  for (const upload of uploads) {
    expect(upload.get('type')).toBeNull();
    expect((upload.get('file') as File).name).toBe('updated.pdf');
  }
});

it('shows the failure, surfaces a failed retry, then refreshes a successfully requeued extraction', async () => {
  let retries = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        expect(path).toBe('/api/documents/uploaded/versions/1/retry');
        if (++retries === 1)
          return new Response('Unavailable', { status: 503 });
        return Response.json({
          documentId: 'uploaded',
          version: 1,
          status: 'queued',
        });
      }
      return Response.json(
        retries < 2
          ? {
              ...queued,
              status: 'failed',
              error: {
                code: 'PDF_PARSE_FAILED',
                message: 'PDF was unreadable.',
              },
              retryable: true,
            }
          : queued,
      );
    }),
  );
  openPage('/documents/uploaded');
  expect(await screen.findByText('PDF was unreadable.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Retry extraction' }));
  expect((await screen.findByRole('alert')).textContent).toContain('HTTP 503');
  fireEvent.click(screen.getByRole('button', { name: 'Retry extraction' }));
  expect(
    await screen.findByRole('heading', { name: 'Queued for extraction' }),
  ).toBeTruthy();
  expect(retries).toBe(2);
});

it('keeps a cached numbered version read-only when its successor is uploaded', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 15_000 } },
  });
  const original = {
    ...queued,
    status: 'extracted',
    pages: ['Original lease'],
  };
  let latest = 1;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = '/api/documents/' + queued.id;
      if (url === path + '/versions' && init?.method === 'POST') {
        latest = 2;
        return Response.json(
          { documentId: queued.id, version: 2, status: 'queued' },
          { status: 202 },
        );
      }
      return Response.json({
        ...original,
        version: url === path ? latest : 1,
        versions: latest === 2 ? [2, 1] : [1],
        reviewableVersion: latest,
      });
    }),
  );
  openPage('/documents/' + queued.id + '/versions/1', client);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Upload new version' }),
  );
  const dialog = within(screen.getByRole('dialog'));
  const pdf = new File(['%PDF-1.7'], 'revision.pdf');
  fireEvent.drop(dialog.getByLabelText('PDF file').parentElement!, {
    dataTransfer: { files: { item: () => pdf } },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Upload PDF' }));
  await waitFor(() => {
    expect(
      (screen.getByLabelText('Document version') as HTMLSelectElement).value,
    ).toBe('2');
  });
  fireEvent.change(screen.getByLabelText('Document version'), {
    target: { value: '1' },
  });
  expect(await screen.findByText('Viewing a previous version.')).toBeTruthy();
  expect(
    screen.getByRole('option', { name: 'Version 2 (current)' }),
  ).toBeTruthy();
});
