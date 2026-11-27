import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, CheckCheck, CircleDot, Clock3, FileSearch, FileText, History } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { documentPath } from './api'
import { documentQueries, isActive } from './queries'
import { DocumentIcon } from './DocumentList'
import { ReviewField } from './ReviewField'
import { Dialog, ErrorNotice, RetryExtraction, Status, UploadButton } from './shared'

export function DetailRoute() {
  const { t } = useTranslation()
  const { id, version } = useParams(),
    n = Number(version)
  if (!id || (version !== undefined && (!Number.isSafeInteger(n) || n < 1)))
    return (
      <div className="empty">
        <h1>{t('detail.missing')}</h1>
        <Link to="/">{t('app.back')}</Link>
      </div>
    )
  return <DocumentDetail id={id} selected={version === undefined ? undefined : n} />
}
function DocumentDetail({ id, selected }: { id: string; selected?: number }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [showSource, setShowSource] = useState(false)
  const docQuery = useQuery(documentQueries.detail(id, selected))
  const data = docQuery.data
  if (docQuery.isLoading)
    return (
      <div role="status" className="loading">
        {t('detail.loading')}
      </div>
    )
  if (docQuery.error || !data)
    return (
      <>
        <Link className="back" to="/">
          <ArrowLeft size={15} /> {t('common.allDocuments')}
        </Link>
        <ErrorNotice
          error={docQuery.error ?? new Error(t('detail.unavailable'))}
          retry={() => void docQuery.refetch()}
        />
      </>
    )
  const current = Math.max(data.version, ...data.versions),
    historical = data.version < current
  const pending = data.fields.filter((f) => !f.review),
    reviewed = data.fields.filter((f) => f.review)
  const count = reviewed.length,
    total = data.fields.length
  return (
    <>
      <Link className="back" to="/">
        <ArrowLeft size={14} /> {t('common.allDocuments')}
      </Link>
      <div className="detail-head">
        <DocumentIcon type={data.type} />
        <div>
          <div className="type-sub">
            {t(`types.${data.type}`)} <i>·</i> {t('common.version', { version: data.version })}
            {data.extractionSource === 'recorded' && (
              <>
                {' '}
                <i>·</i> {t('common.recorded')}
              </>
            )}
          </div>
          <h1>{data.title}</h1>
        </div>
      </div>
      <div className="document-controls">
        <div className="control-start">
          <Status state={data.status} />
          <label className="version-select">
            <History size={15} />
            <select
              aria-label={t('detail.versionSelect')}
              value={data.version}
              onChange={(e) => {
                const v = Number(e.target.value)
                navigate(documentPath(id) + (v === current ? '' : '/versions/' + v))
              }}
            >
              {[...data.versions]
                .sort((a, b) => b - a)
                .map((v) => (
                  <option value={v} key={v}>
                    {t(v === current ? 'detail.currentVersion' : 'common.version', { version: v })}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="control-end">
          {!!data.pages.length && (
            <button className="button secondary" onClick={() => setShowSource(true)}>
              <FileText size={15} /> {t('detail.source')}
            </button>
          )}
          <UploadButton id={id} />
        </div>
      </div>
      {historical && (
        <p className="historic-notice">
          <History size={15} /> {t('detail.historical')}{' '}
          <Link to={documentPath(id)}>{t('common.currentLink')}</Link>
        </p>
      )}
      {isActive(data.status) && (
        <div className="empty processing" role="status">
          <Clock3 size={28} />
          <h2>{t(data.status === 'queued' ? 'detail.queued' : 'detail.extracting')}</h2>
          <p>{t('detail.processing')}</p>
        </div>
      )}
      {data.status === 'failed' && (
        <div className="empty failed">
          <FileSearch size={28} />
          <h2>{t('detail.failed')}</h2>
          <p>{data.error?.message ?? t('detail.unreadable')}</p>
          {data.retryable && <RetryExtraction id={id} version={data.version} />}
        </div>
      )}
      {data.status === 'extracted' && (
        <>
          <section className="review-overview" aria-label={t('common.progress')}>
            <div className="review-count">
              <span>{t('common.progress')}</span>
              <strong>
                <Trans
                  i18nKey="detail.reviewedCount"
                  count={total}
                  values={{ reviewed: count }}
                  components={{ secondary: <span /> }}
                />
              </strong>
            </div>
            <span className="progress-track">
              <i style={{ width: (total ? (count * 100) / total : 0) + '%' }} />
            </span>
          </section>
          <section aria-labelledby="pending-heading" className="review-group">
            <h2 id="pending-heading">
              <CircleDot size={18} /> {t('common.needsReview')}{' '}
              <span>{t('value.number', { amount: pending.length })}</span>
            </h2>
            {pending.length ? (
              pending.map((f) => (
                <ReviewField
                  key={f.id}
                  field={f}
                  id={id}
                  version={data.version}
                  historical={historical}
                />
              ))
            ) : (
              <div className="all-reviewed">
                <CheckCheck size={17} />
                {t('detail.allReviewed')}
              </div>
            )}
          </section>
          <section aria-labelledby="reviewed-heading" className="review-group">
            <h2 id="reviewed-heading">
              <CheckCheck size={18} /> {t('common.reviewed')}{' '}
              <span>{t('value.number', { amount: reviewed.length })}</span>
            </h2>
            {reviewed.length ? (
              reviewed.map((f) => (
                <ReviewField
                  key={f.id}
                  field={f}
                  id={id}
                  version={data.version}
                  historical={historical}
                />
              ))
            ) : (
              <p className="group-empty">{t('detail.noReviews')}</p>
            )}
          </section>
        </>
      )}
      {showSource && (
        <Dialog title={t('detail.sourceVersion', { version: data.version })} close={() => setShowSource(false)}>
          <div className="page-list">
            {data.pages.map((page, i) => (
              <section key={i}>
                <h3>{t('common.page', { page: i + 1 })}</h3>
                <pre>{page}</pre>
              </section>
            ))}
          </div>
        </Dialog>
      )}
    </>
  )
}
