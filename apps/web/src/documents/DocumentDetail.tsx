import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, CheckCheck, CircleDot, Clock3, FileSearch, FileText, History } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { documentPath } from './api'
import { documentQueries, isActive } from './queries'
import { typeLabels } from './presentation'
import { DocumentIcon } from './DocumentList'
import { ReviewField } from './ReviewField'
import { Dialog, ErrorNotice, RetryExtraction, Status, UploadButton } from './shared'

export function DetailRoute() {
  const { id, version } = useParams(),
    n = Number(version)
  if (!id || (version !== undefined && (!Number.isSafeInteger(n) || n < 1)))
    return (
      <div className="empty">
        <h1>Version not found</h1>
        <Link to="/">Back to documents</Link>
      </div>
    )
  return <DocumentDetail id={id} selected={version === undefined ? undefined : n} />
}
function DocumentDetail({ id, selected }: { id: string; selected?: number }) {
  const navigate = useNavigate()
  const [showSource, setShowSource] = useState(false)
  const docQuery = useQuery(documentQueries.detail(id, selected))
  const data = docQuery.data
  if (docQuery.isLoading)
    return (
      <div role="status" className="loading">
        Loading document…
      </div>
    )
  if (docQuery.error || !data)
    return (
      <>
        <Link className="back" to="/">
          <ArrowLeft size={15} /> All documents
        </Link>
        <ErrorNotice
          error={docQuery.error ?? new Error('Document unavailable.')}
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
        <ArrowLeft size={14} /> All documents
      </Link>
      <div className="detail-head">
        <DocumentIcon type={data.type} />
        <div>
          <div className="type-sub">
            {typeLabels[data.type]} <i>·</i> Version {data.version}
            {data.extractionSource === 'recorded' && (
              <>
                {' '}
                <i>·</i> Recorded sample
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
              aria-label="Document version"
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
                    Version {v}
                    {v === current ? ' (current)' : ''}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="control-end">
          {!!data.pages.length && (
            <button className="button secondary" onClick={() => setShowSource(true)}>
              <FileText size={15} /> Source text
            </button>
          )}
          <UploadButton id={id} />
        </div>
      </div>
      {historical && (
        <p className="historic-notice">
          <History size={15} /> Viewing a previous version.{' '}
          <Link to={documentPath(id)}>Open current version</Link>
        </p>
      )}
      {isActive(data.status) && (
        <div className="empty processing" role="status">
          <Clock3 size={28} />
          <h2>{data.status === 'queued' ? 'Queued for extraction' : 'Extracting fields'}</h2>
          <p>You can close this page. The document will be ready for review when extraction finishes.</p>
        </div>
      )}
      {data.status === 'failed' && (
        <div className="empty failed">
          <FileSearch size={28} />
          <h2>Extraction failed</h2>
          <p>{data.error?.message ?? 'The PDF could not be processed.'}</p>
          {data.retryable && <RetryExtraction id={id} version={data.version} />}
        </div>
      )}
      {data.status === 'extracted' && (
        <>
          <section className="review-overview" aria-label="Review progress">
            <div className="review-count">
              <span>Review progress</span>
              <strong>
                {count} <span>of {total} fields reviewed</span>
              </strong>
            </div>
            <span className="progress-track">
              <i style={{ width: (total ? (count * 100) / total : 0) + '%' }} />
            </span>
          </section>
          <section aria-labelledby="pending-heading" className="review-group">
            <h2 id="pending-heading">
              <CircleDot size={18} /> Needs review <span>{pending.length}</span>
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
                All fields in this version have been reviewed.
              </div>
            )}
          </section>
          <section aria-labelledby="reviewed-heading" className="review-group">
            <h2 id="reviewed-heading">
              <CheckCheck size={18} /> Reviewed <span>{reviewed.length}</span>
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
              <p className="group-empty">Approved and corrected fields appear here.</p>
            )}
          </section>
        </>
      )}
      {showSource && (
        <Dialog title={'Source text · Version ' + data.version} close={() => setShowSource(false)}>
          <div className="page-list">
            {data.pages.map((page, i) => (
              <section key={i}>
                <h3>Page {i + 1}</h3>
                <pre>{page}</pre>
              </section>
            ))}
          </div>
        </Dialog>
      )}
    </>
  )
}
