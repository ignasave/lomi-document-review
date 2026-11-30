import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Clock3, FileSearch } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ErrorNotice } from '../../components/ErrorNotice';
import { RetryExtraction } from '../components/RetryExtraction';
import { documentQueries, isActive } from '../queries';
import { documentPath } from '../api';
import { DocumentHeader } from './DocumentHeader';
import { DocumentReview } from './DocumentReview';
import { SourceTextDialog } from './SourceTextDialog';

export function DetailRoute() {
  const { t } = useTranslation();
  const { id, version } = useParams();
  const selectedVersion = version === undefined ? undefined : Number(version);
  if (
    !id ||
    (selectedVersion !== undefined &&
      (!Number.isSafeInteger(selectedVersion) || selectedVersion < 1))
  ) {
    return (
      <div className="empty">
        <h1>{t('detail.missing')}</h1>
        <Link to="/">{t('app.back')}</Link>
      </div>
    );
  }
  return <DocumentDetail id={id} selectedVersion={selectedVersion} />;
}

function DocumentDetail({
  id,
  selectedVersion,
}: {
  id: string;
  selectedVersion?: number;
}) {
  const { t } = useTranslation();
  const [showSource, setShowSource] = useState(false);
  const query = useQuery(documentQueries.detail(id, selectedVersion));
  const document = query.data;

  if (query.isLoading) {
    return (
      <div role="status" className="loading">
        {t('detail.loading')}
      </div>
    );
  }
  if (query.error || !document) {
    return (
      <>
        <Link className="back" to="/">
          <ArrowLeft size={15} /> {t('common.allDocuments')}
        </Link>
        <ErrorNotice
          error={query.error ?? new Error(t('detail.unavailable'))}
          retry={() => void query.refetch()}
        />
      </>
    );
  }

  const currentVersion = Math.max(document.version, ...document.versions);
  return (
    <>
      <Link className="back" to="/">
        <ArrowLeft size={14} /> {t('common.allDocuments')}
      </Link>
      <DocumentHeader
        document={document}
        currentVersion={currentVersion}
        onOpenSource={() => setShowSource(true)}
      />
      {isActive(document.status) && (
        <div className="empty processing" role="status">
          <Clock3 size={28} />
          <h2>
            {t(
              document.status === 'queued'
                ? 'detail.queued'
                : 'detail.extracting',
            )}
          </h2>
          <p>{t('detail.processing')}</p>
        </div>
      )}
      {document.status === 'failed' && (
        <div className="empty failed">
          <FileSearch size={28} />
          <h2>{t('detail.failed')}</h2>
          <p>{document.error?.message ?? t('detail.unreadable')}</p>
          {document.reviewableVersion !== null && (
            <Link
              to={documentPath(id) + '/versions/' + document.reviewableVersion}
            >
              {t('detail.reviewVersion', {
                version: document.reviewableVersion,
              })}
            </Link>
          )}
          {document.retryable && (
            <RetryExtraction id={id} version={document.version} />
          )}
        </div>
      )}
      {document.status === 'extracted' && (
        <DocumentReview
          document={document}
          historical={document.version !== document.reviewableVersion}
        />
      )}
      {showSource && (
        <SourceTextDialog
          pages={document.pages}
          version={document.version}
          onClose={() => setShowSource(false)}
        />
      )}
    </>
  );
}
