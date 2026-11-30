import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { refreshDocument } from '../queries';

export function RetryExtraction({
  id,
  version,
}: {
  id: string;
  version: number;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api.retry(id, version),
    onSuccess: () => refreshDocument(client, id, version),
  });
  return (
    <span className="retry">
      <button
        className="text-button"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        <RefreshCw size={14} />
        {t(mutation.isPending ? 'upload.retrying' : 'upload.retry')}
      </button>
      {mutation.error && <small role="alert">{mutation.error.message}</small>}
    </span>
  );
}
