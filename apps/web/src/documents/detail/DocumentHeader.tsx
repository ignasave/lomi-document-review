import type { DocumentDetail } from '@lomi/contracts/document-detail';
import { FileText, History } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { documentPath } from '../api';
import { DocumentIcon } from '../components/DocumentIcon';
import { ExtractionStatusBadge } from '../components/ExtractionStatusBadge';
import { UploadButton } from '../upload/UploadButton';

interface DocumentHeaderProps {
  document: DocumentDetail;
  currentVersion: number;
  onOpenSource: () => void;
}

export function DocumentHeader({
  document,
  currentVersion,
  onOpenSource,
}: DocumentHeaderProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const path = documentPath(document.id);

  function selectVersion(version: number) {
    navigate(version === currentVersion ? path : path + '/versions/' + version);
  }

  return (
    <>
      <div className="detail-head">
        <DocumentIcon type={document.type} />
        <div>
          <div className="type-sub">
            {t(`types.${document.type}`)} <i>·</i>{' '}
            {t('common.version', { version: document.version })}
            {document.extractionSource === 'recorded' && (
              <>
                {' '}
                <i>·</i> {t('common.recorded')}
              </>
            )}
          </div>
          <h1>{document.title}</h1>
        </div>
      </div>
      <div className="document-controls">
        <div className="control-start">
          <ExtractionStatusBadge state={document.status} />
          <label className="version-select">
            <History size={15} />
            <select
              aria-label={t('detail.versionSelect')}
              value={document.version}
              onChange={(event) => selectVersion(Number(event.target.value))}
            >
              {[...document.versions]
                .sort((a, b) => b - a)
                .map((version) => (
                  <option value={version} key={version}>
                    {t(
                      version === currentVersion
                        ? 'detail.currentVersion'
                        : 'common.version',
                      { version },
                    )}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="control-end">
          {document.pages.length > 0 && (
            <button className="button secondary" onClick={onOpenSource}>
              <FileText size={15} /> {t('detail.source')}
            </button>
          )}
          <UploadButton id={document.id} />
        </div>
      </div>
      {document.version < currentVersion && (
        <p className="historic-notice">
          <History size={15} />{' '}
          {t(
            document.version === document.reviewableVersion
              ? 'detail.newerFailed'
              : 'detail.historical',
          )}{' '}
          <Link to={path}>{t('common.currentLink')}</Link>
        </p>
      )}
    </>
  );
}
