import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type { ExtractionStatus } from '@lomi/contracts/extraction-status';
import { api } from './api';

const listKey = ['documents', 'list'] as const;
const detailKey = (id: string) =>
  ['documents', 'detail', id, 'current'] as const;
const versionKey = (id: string, v: number) =>
  ['documents', 'detail', id, 'version', v] as const;
const interval = 1500;

export const isActive = (status: ExtractionStatus | undefined) =>
  status === 'queued' || status === 'extracting';

export const documentQueries = {
  list: () =>
    queryOptions({
      queryKey: listKey,
      queryFn: ({ signal }) => api.list(signal),
      refetchInterval: (q) =>
        q.state.data?.some((d) => isActive(d.status)) ? interval : false,
    }),
  detail: (id: string, version?: number) =>
    queryOptions({
      queryKey: version === undefined ? detailKey(id) : versionKey(id, version),
      queryFn: ({ signal }) =>
        version === undefined
          ? api.current(id, signal)
          : api.version(id, version, signal),
      refetchInterval: (q) => {
        const detail = q.state.data;
        // An extracted predecessor can become editable again if all its successors fail.
        return isActive(detail?.status) ||
          (detail?.status === 'extracted' && detail.reviewableVersion === null)
          ? interval
          : false;
      },
      refetchOnWindowFocus: false,
    }),
};

export async function refreshDocument(
  client: QueryClient,
  id: string,
  version?: number,
) {
  const details = ['documents', 'detail', id] as const;
  if (version === undefined) {
    // A new version changes the selector and editability of every historical snapshot.
    client.removeQueries({ queryKey: details, type: 'inactive' });
  }
  const keys =
    version === undefined
      ? [listKey, details]
      : [listKey, detailKey(id), versionKey(id, version)];
  await Promise.all(
    keys.map((queryKey) => client.invalidateQueries({ queryKey })),
  );
}
