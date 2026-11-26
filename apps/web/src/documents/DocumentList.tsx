import { useQuery } from '@tanstack/react-query'
import type { DocumentSummary } from '@lomi/contracts/document-summary'
import type { DocumentType } from '@lomi/contracts/document-type'
import {
  ArrowRight,
  ChartNoAxesColumnIncreasing,
  CheckCheck,
  CircleDot,
  FileStack,
  Files,
  Inbox,
  ReceiptText,
  ScrollText,
  Search,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { documentPath } from './api'
import { reviewedCount, typeLabels } from './presentation'
import { documentQueries } from './queries'
import { ErrorNotice, RetryExtraction, Status, UploadButton } from './shared'

export function DocumentIcon({ type, small }: { type: DocumentType; small?: boolean }) {
  const Icon = { invoice: ReceiptText, lease: ScrollText, market_report: ChartNoAxesColumnIncreasing }[
    type
  ]
  return (
    <span aria-hidden="true" className={'document-icon ' + type + (small ? ' small' : '')}>
      <Icon size={small ? 18 : 23} strokeWidth={1.6} />
    </span>
  )
}

function DocumentRow({ doc }: { doc: DocumentSummary }) {
  const reviewed = reviewedCount(doc.progress),
    total = doc.progress.pending + reviewed
  const pct = total ? (reviewed * 100) / total : 0
  return (
    <tr>
      <td>
        <div className="doc-cell">
          <DocumentIcon type={doc.type} />
          <div>
            <Link className="doc-link" to={documentPath(doc.id)}>
              {doc.title}
            </Link>
            <span className="type-sub">
              {typeLabels[doc.type]}
              {doc.extractionSource === 'recorded' && (
                <>
                  {' '}
                  <i>·</i> Recorded sample
                </>
              )}
            </span>
          </div>
        </div>
      </td>
      <td>
        <span className="version-chip">v{doc.version}</span>
      </td>
      <td>
        <Status state={doc.status} />
        {doc.status === 'failed' && <RetryExtraction id={doc.id} version={doc.version} />}
      </td>
      <td>
        {total ? (
          <div className="row-progress">
            <span>
              <strong>{reviewed}</strong> / {total}
            </span>
            <span className="progress-track">
              <i style={{ width: pct + '%' }} />
            </span>
          </div>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td>
        <Link to={documentPath(doc.id)} className="row-arrow" aria-label={'Open ' + doc.title}>
          <ArrowRight size={16} />
        </Link>
      </td>
    </tr>
  )
}
export function DocumentList() {
  const query = useQuery(documentQueries.list()),
    [params] = useSearchParams()
  const selectedType = params.get('type')
  const [search, setSearch] = useState(''),
    [tab, setTab] = useState<'all' | 'pending' | 'done'>('all')
  const scoped = (query.data ?? []).filter((d) => !selectedType || d.type === selectedType)
  const docs = scoped.filter(
    (d) =>
      d.title.toLowerCase().includes(search.trim().toLowerCase()) &&
      (tab === 'all' ||
        (tab === 'pending'
          ? d.progress.pending > 0
          : d.status === 'extracted' && d.progress.pending === 0)),
  )
  const heading =
    (
      { invoice: 'Invoices', lease: 'Leases', market_report: 'Market reports' } as Record<string, string>
    )[selectedType ?? ''] ?? 'Document library'
  const pending = scoped.reduce((n, d) => n + d.progress.pending, 0)
  const reviewed = scoped.reduce((n, d) => n + reviewedCount(d.progress), 0)
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{heading}</h1>
          <p>Manage documents and review extracted fields against their sources.</p>
        </div>
        <UploadButton />
      </div>
      <section aria-label="Review overview" className="stats">
        {(
          [
            [FileStack, 'Documents', scoped.length, 'documents'],
            [CircleDot, 'Fields to review', pending, 'pending'],
            [CheckCheck, 'Fields reviewed', reviewed, 'reviewed'],
          ] as const
        ).map(([Icon, label, value, tone]) => (
          <div key={label} className={'stat-card ' + tone}>
            <span className="stat-label">{label}</span>
            <span className="stat-value">{query.data ? value : '—'}</span>
            <span className="stat-icon">
              <Icon size={23} strokeWidth={1.6} />
            </span>
          </div>
        ))}
      </section>
      <section className="library-table" aria-label="Documents">
        <div className="table-toolbar">
          <div className="filters" role="group" aria-label="Filter by review state">
            {(
              [
                ['all', 'All documents'],
                ['pending', 'Needs review'],
                ['done', 'Reviewed'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                className={tab === value ? 'active' : ''}
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="search">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search documents"
              placeholder="Search documents…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {query.isLoading ? (
          <div className="loading" role="status">
            Loading documents…
          </div>
        ) : query.error ? (
          <ErrorNotice error={query.error} retry={() => void query.refetch()} />
        ) : docs.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Document name</th>
                  <th>Version</th>
                  <th>Extraction</th>
                  <th>Review progress</th>
                  <th aria-label="Open document" />
                </tr>
              </thead>
              <tbody>
                {docs.map((doc) => (
                  <DocumentRow key={doc.id} doc={doc} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            {scoped.length ? <Search size={30} /> : <Inbox size={30} />}
            <h2>{scoped.length ? 'No matching documents' : 'No documents yet'}</h2>
            <p>
              {scoped.length
                ? 'Try another search or review filter.'
                : 'Upload your first PDF to start the review.'}
            </p>
            {scoped.length ? (
              <button
                className="button secondary"
                onClick={() => {
                  setTab('all')
                  setSearch('')
                }}
              >
                Clear filters
              </button>
            ) : (
              <UploadButton />
            )}
          </div>
        )}
        {!!query.data && !query.error && (
          <div className="table-foot">
            <Files size={14} />
            {docs.length} {docs.length === 1 ? 'document' : 'documents'}
          </div>
        )}
      </section>
    </>
  )
}
