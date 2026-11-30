import type { DocumentSummary } from '@lomi/contracts/document-summary';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ProgressTrack } from '../../components/ProgressTrack';
import { documentPath } from '../api';
import { DocumentIcon } from '../components/DocumentIcon';
import { ExtractionStatusBadge } from '../components/ExtractionStatusBadge';
import { RetryExtraction } from '../components/RetryExtraction';
import { reviewedCount } from '../presentation';

export function DocumentTable({ documents }: { documents: DocumentSummary[] }) {
  const { t } = useTranslation();
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>{t('library.name')}</th>
            <th>{t('library.version')}</th>
            <th>{t('library.extraction')}</th>
            <th>{t('common.progress')}</th>
            <th aria-label={t('library.openDocument')} />
          </tr>
        </thead>
        <tbody>
          {documents.map((doc) => (
            <DocumentRow key={doc.id} doc={doc} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DocumentRow({ doc }: { doc: DocumentSummary }) {
  const { t } = useTranslation();
  const reviewed = reviewedCount(doc.progress);
  const total = doc.progress.pending + reviewed;
  const path = documentPath(doc.id);
  return (
    <tr>
      <td>
        <div className="doc-cell">
          <DocumentIcon type={doc.type} />
          <div>
            <Link className="doc-link" to={path}>
              {doc.title}
            </Link>
            <span className="type-sub">
              {t(`types.${doc.type}`)}
              {doc.extractionSource === 'recorded' && (
                <>
                  {' '}
                  <i>·</i> {t('common.recorded')}
                </>
              )}
            </span>
          </div>
        </div>
      </td>
      <td>
        <span className="version-chip">
          {t('library.shortVersion', { version: doc.version })}
        </span>
      </td>
      <td>
        <ExtractionStatusBadge state={doc.status} />
        {doc.status === 'failed' && (
          <RetryExtraction id={doc.id} version={doc.version} />
        )}
      </td>
      <td>
        {total ? (
          <div className="row-progress">
            <span>
              <strong>{t('value.number', { amount: reviewed })}</strong> /{' '}
              {t('value.number', { amount: total })}
            </span>
            <ProgressTrack completed={reviewed} total={total} />
          </div>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td>
        <Link
          to={path}
          className="row-arrow"
          aria-label={t('library.openTitle', { title: doc.title })}
        >
          <ArrowRight size={16} />
        </Link>
      </td>
    </tr>
  );
}
