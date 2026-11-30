// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from '@tanstack/react-query';
import type { DocumentDetail } from '@lomi/contracts/document-detail';
import type { DocumentSummary } from '@lomi/contracts/document-summary';
import { App } from '../src/App';
import { documentQueries } from '../src/documents/queries';

const summary: DocumentSummary = {
  id: 'doc-1',
  title: 'Meridian Office Supplies',
  type: 'invoice',
  version: 1,
  status: 'extracted',
  extractionSource: 'live',
  progress: { pending: 1, approved: 0, corrected: 0, carriedOver: 0 },
};
const detail: DocumentDetail = {
  ...summary,
  reviewableVersion: 1,
  versions: [1],
  pages: ['Total due: $5,230.29'],
  error: null,
  retryable: false,
  fields: [
    {
      id: 'f-total',
      fieldKey: 'total_amount',
      fieldType: 'money',
      value: 523029,
      effectiveValue: 523029,
      quote: 'Total due: $5,230.29',
      page: 1,
      gapReason: null,
      review: null,
      previous: null,
    },
  ],
};
function client() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
}
function app(path: string) {
  const q = client();
  const view = render(
    <QueryClientProvider client={q}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, q };
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe('review workspace', () => {
  it('recovers a failed document list and offers a first upload when the retry returns no documents', async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(Response.json([]));
    vi.stubGlobal('fetch', fetch);
    app('/');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not reach the server.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    const empty = await screen.findByRole('heading', {
      name: 'No documents yet',
    });
    expect(
      within(empty.parentElement!).getByRole('button', {
        name: 'Upload document',
      }),
    ).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('filters the list by title and provides an action to clear a search', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json([summary])),
    );
    app('/');
    await screen.findByRole('link', { name: summary.title });
    expect(screen.getByText('1 document')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'other client' },
    });
    expect(screen.getByText('No matching documents')).toBeTruthy();
    expect(screen.getByText('0 documents')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('link', { name: summary.title })).toBeTruthy();
  });

  it('shows an English message when the server returns an unreadable response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>Unavailable</html>')),
    );
    app('/');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'The server returned an unexpected response.',
    );
  });

  it('preserves every cent when opening and saving a large correction', async () => {
    const cents = Number.MAX_SAFE_INTEGER - 1;
    const field = {
      ...detail.fields[0],
      fieldKey: 'custom_amount',
      value: cents,
      effectiveValue: cents,
    };
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Response.json({
          valueId: field.id,
          action: 'correct',
          effectiveValue: cents,
          note: null,
          sourceReviewId: null,
        });
      }
      return Response.json({ ...detail, fields: [field] });
    });
    vi.stubGlobal('fetch', fetch);
    app('/documents/doc-1');
    const row = within(
      await screen.findByRole('article', { name: 'Custom amount' }),
    );
    expect(row.getByText('$90,071,992,547,409.90')).toBeTruthy();
    fireEvent.click(row.getByRole('button', { name: 'Correct value' }));
    expect(
      (row.getByLabelText('Corrected value (USD)') as HTMLInputElement).value,
    ).toBe('90071992547409.90');
    fireEvent.click(row.getByRole('button', { name: 'Save correction' }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/values/f-total/review',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ action: 'correct', value: cents }),
        }),
      ),
    );
  });

  it('blocks invalid corrections and submits a valid zero and trimmed note once', async () => {
    let finishReview!: (response: Response) => void;
    const review = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finishReview = resolve;
        }),
    );
    const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? review() : Response.json(detail),
    );
    vi.stubGlobal('fetch', fetch);
    app('/documents/doc-1');
    const row = within(
      await screen.findByRole('article', { name: 'Total amount' }),
    );
    fireEvent.click(row.getByRole('button', { name: 'Correct value' }));
    const value = row.getByLabelText('Corrected value (USD)');
    const form = value.closest('form')!;
    fireEvent.change(value, { target: { value: '0.001' } });
    fireEvent.submit(form);
    const alert = await row.findByRole('alert');
    expect(alert.textContent).toContain('two decimal places');
    expect(value.getAttribute('aria-describedby')).toBe(alert.id);
    expect(value).toBe(document.activeElement);
    expect(review).not.toHaveBeenCalled();

    fireEvent.change(value, { target: { value: '-0.00' } });
    fireEvent.change(row.getByLabelText(/Note/), {
      target: { value: '  Paid in full  ' },
    });
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(review).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith(
      '/api/values/f-total/review',
      expect.objectContaining({
        body: JSON.stringify({
          action: 'correct',
          value: 0,
          note: 'Paid in full',
        }),
      }),
    );
    finishReview(
      Response.json({
        valueId: 'f-total',
        action: 'correct',
        effectiveValue: 0,
        note: 'Paid in full',
        sourceReviewId: null,
      }),
    );
    await waitFor(() =>
      expect(row.queryByRole('button', { name: 'Save correction' })).toBeNull(),
    );
  });

  it('retains a correction draft when a newer version wins the race', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          const headers = new Headers(init.headers);
          expect(headers.get('Accept-Language')).toBe('en');
          expect(headers.get('Content-Type')).toBe('application/json');
          return Response.json(
            {
              code: 'VERSION_NOT_CURRENT',
              message: 'Version 2 is now current.',
              requestId: 'r1',
              currentVersion: 2,
            },
            { status: 409 },
          );
        }
        return Response.json(detail);
      }),
    );
    app('/documents/doc-1');
    const row = await screen.findByRole('article', { name: 'Total amount' });
    fireEvent.click(within(row).getByRole('button', { name: 'Correct value' }));
    const draft = within(row).getByLabelText(
      'Corrected value (USD)',
    ) as HTMLInputElement;
    fireEvent.change(draft, { target: { value: '6000.10' } });
    fireEvent.change(within(row).getByLabelText(/Note/), {
      target: { value: 'Draft note' },
    });
    fireEvent.click(
      within(row).getByRole('button', { name: 'Save correction' }),
    );
    await screen.findByRole('alert');
    expect(draft.value).toBe('6000.10');
    expect(
      screen
        .getByRole('link', { name: 'Open current version' })
        .getAttribute('href'),
    ).toBe('/documents/doc-1/versions/2');
    fireEvent.click(within(row).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Correct value' }));
    expect(
      (within(row).getByLabelText('Corrected value (USD)') as HTMLInputElement)
        .value,
    ).toBe('5230.29');
    expect((within(row).getByLabelText(/Note/) as HTMLInputElement).value).toBe(
      '',
    );
    expect(within(row).queryByRole('alert')).toBeNull();
  });

  it('shows the absence reason, confirms it, and refreshes the visible review group', async () => {
    let confirmed = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string, init?: RequestInit) => {
        const result = {
          valueId: 'f-total',
          action: 'confirm_absence',
          effectiveValue: null,
          note: null,
          sourceReviewId: null,
        };
        if (init?.method === 'POST') {
          confirmed = true;
          return Response.json(result);
        }
        return Response.json({
          ...detail,
          fields: [
            {
              ...detail.fields[0],
              value: null,
              effectiveValue: null,
              quote: null,
              page: null,
              gapReason: 'Amount absent in the PDF.',
              review: confirmed ? result : null,
            },
          ],
        });
      }),
    );
    app('/documents/doc-1');
    expect(await screen.findByText('Amount absent in the PDF.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm absence' }));
    await screen.findByText('Absence confirmed');
    expect(
      within(screen.getByRole('region', { name: 'Reviewed 1' })).getByRole(
        'article',
      ),
    ).toBeTruthy();
  });

  it('polls while active and stops after extraction', async () => {
    vi.useFakeTimers();
    let reads = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json([
          { ...summary, status: ++reads === 1 ? 'queued' : 'extracted' },
        ]),
      ),
    );
    const q = client(),
      observer = new QueryObserver(q, documentQueries.list());
    const unsubscribe = observer.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toBe(1);
    await vi.advanceTimersByTimeAsync(1501);
    expect(reads).toBe(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(reads).toBe(2);
    unsubscribe();
    q.clear();
  });

  it.each([undefined, 1])(
    'polls the selected detail (%s) only until extraction finishes',
    async (version) => {
      vi.useFakeTimers();
      const statuses = ['queued', 'extracting', 'extracted'] as const;
      let reads = 0;
      const url =
        '/api/documents/' + detail.id + (version ? '/versions/' + version : '');
      const fetch = vi.fn(async () =>
        Response.json({
          ...detail,
          status: statuses[Math.min(reads++, statuses.length - 1)],
        }),
      );
      vi.stubGlobal('fetch', fetch);
      const q = client();
      const observer = new QueryObserver(
        q,
        documentQueries.detail(detail.id, version),
      );
      const unsubscribe = observer.subscribe(() => {});
      try {
        await vi.advanceTimersByTimeAsync(0);
        expect(observer.getCurrentResult().data?.status).toBe('queued');
        await vi.advanceTimersByTimeAsync(1500);
        expect(observer.getCurrentResult().data?.status).toBe('extracting');
        await vi.advanceTimersByTimeAsync(1500);
        expect(observer.getCurrentResult().data?.status).toBe('extracted');
        await vi.advanceTimersByTimeAsync(4500);
        expect(reads).toBe(3);
        expect(fetch).toHaveBeenCalledWith(
          url,
          expect.objectContaining({ signal: expect.any(AbortSignal) }),
        );
      } finally {
        unsubscribe();
        q.clear();
      }
    },
  );

  it('uses the displayed version for progress when the current version advances during a read', async () => {
    const fetch = vi.fn(async (input: string) => {
      if (input.endsWith('/progress')) {
        return Response.json({
          version: 2,
          status: 'queued',
          pending: 0,
          approved: 0,
          corrected: 0,
          carriedOver: 0,
        });
      }
      return Response.json(detail);
    });
    vi.stubGlobal('fetch', fetch);
    app('/documents/doc-1');
    await screen.findByRole('article', { name: 'Total amount' });
    await waitFor(() => {
      expect(fetch.mock.calls.map(([url]) => url)).toEqual([
        '/api/documents/doc-1',
      ]);
      expect(
        screen.getByRole('region', { name: 'Review progress' }).textContent,
      ).toContain('0 of 1 field reviewed');
    });
  });

  it('opens the editable predecessor from a failed upload and saves a review on that version', async () => {
    const versions = [2, 1];
    const failed = {
      ...detail,
      version: 2,
      versions,
      status: 'failed',
      fields: [],
      retryable: true,
    };
    const first = { ...detail, versions };
    const posts = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts(url, JSON.parse(String(init.body)));
          return Response.json({
            valueId: 'f-total',
            action: 'approve',
            effectiveValue: 523029,
            note: null,
            sourceReviewId: null,
          });
        }
        return Response.json(url.endsWith('/versions/1') ? first : failed);
      }),
    );
    app('/documents/doc-1');
    fireEvent.click(
      await screen.findByRole('link', { name: 'Review version 1' }),
    );
    const row = await screen.findByRole('article', { name: 'Total amount' });
    fireEvent.click(within(row).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(posts).toHaveBeenCalledWith('/api/values/f-total/review', {
        action: 'approve',
      }),
    );
  });

  it('uses each version’s field type for the original extraction and human correction', async () => {
    const fields = [
      {
        ...detail.fields[0],
        fieldKey: 'adjusted_total',
        fieldType: 'number',
        value: 612645,
        effectiveValue: 612645,
        quote: 'Adjusted total: 612,645 units',
        previous: {
          version: 1,
          page: 2,
          quote: 'Total due: $5,230.29',
          fieldType: 'money',
          value: 523029,
          review: {
            action: 'correct',
            valueId: 'prior-field',
            effectiveValue: 520000,
            note: 'Verified discount',
            sourceReviewId: null,
          },
        },
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          ...detail,
          version: 3,
          reviewableVersion: 3,
          versions: [3, 2, 1],
          fields,
        }),
      ),
    );
    app('/documents/doc-1');
    const row = await screen.findByRole('article', { name: 'Adjusted total' });
    expect(row.textContent).toContain('612,645');
    expect(row.textContent).toContain('$5,230.29');
    expect(row.textContent).toContain('$5,200.00');
    expect(row.textContent).toContain('Verified discount');
    expect(row.textContent).toContain('Previous reading · Version 1');
    expect(row.textContent).toContain('Page 2');
    expect(row.querySelector('.previous blockquote')?.textContent).toBe(
      'Total due: $5,230.29',
    );
  });

  it('aborts an obsolete fetch when navigation leaves the list', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: string, init: RequestInit) => {
        signal = init.signal ?? undefined;
        return new Promise<Response>((_, reject) =>
          signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          ),
        );
      }),
    );
    const view = app('/');
    await waitFor(() => expect(signal).toBeDefined());
    view.unmount();
    expect(signal?.aborted).toBe(true);
    view.q.clear();
  });
});
