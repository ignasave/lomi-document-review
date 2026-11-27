import { useQuery } from '@tanstack/react-query'
import type { DocumentSummary } from '@lomi/contracts/document-summary'
import { documentTypeValues, type DocumentType } from '@lomi/contracts/document-type'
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
import { useTranslation } from 'react-i18next'
import { documentPath } from './api'
import { reviewedCount } from './presentation'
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
  const { t } = useTranslation()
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
        <span className="version-chip">{t('library.shortVersion', { version: doc.version })}</span>
      </td>
      <td>
        <Status state={doc.status} />
        {doc.status === 'failed' && <RetryExtraction id={doc.id} version={doc.version} />}
      </td>
      <td>
        {total ? (
          <div className="row-progress">
            <span>
              <strong>{t('value.number', { amount: reviewed })}</strong> / {t('value.number', { amount: total })}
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
        <Link
          to={documentPath(doc.id)}
          className="row-arrow"
          aria-label={t('library.openTitle', { title: doc.title })}
        >
          <ArrowRight size={16} />
        </Link>
      </td>
    </tr>
  )
}
export function DocumentList() {
  const { t } = useTranslation()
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
  const collection = documentTypeValues.find((type) => type === selectedType)
  const heading = collection ? t(`collections.${collection}`) : t('app.library')
  const pending = scoped.reduce((n, d) => n + d.progress.pending, 0)
  const reviewed = scoped.reduce((n, d) => n + reviewedCount(d.progress), 0)
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{heading}</h1>
          <p>{t('library.description')}</p>
        </div>
        <UploadButton />
      </div>
      <section aria-label={t('library.overview')} className="stats">
        {(
          [
            [FileStack, t('library.documents'), scoped.length, 'documents'],
            [CircleDot, t('library.pending'), pending, 'pending'],
            [CheckCheck, t('library.reviewed'), reviewed, 'reviewed'],
          ] as const
        ).map(([Icon, label, value, tone]) => (
          <div key={tone} className={'stat-card ' + tone}>
            <span className="stat-label">{label}</span>
            <span className="stat-value">{query.data ? t('value.number', { amount: value }) : '—'}</span>
            <span className="stat-icon">
              <Icon size={23} strokeWidth={1.6} />
            </span>
          </div>
        ))}
      </section>
      <section className="library-table" aria-label={t('library.documents')}>
        <div className="table-toolbar">
          <div className="filters" role="group" aria-label={t('library.filter')}>
            {(
              [
                ['all', t('common.allDocuments')],
                ['pending', t('common.needsReview')],
                ['done', t('common.reviewed')],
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
              aria-label={t('library.search')}
              placeholder={t('library.placeholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {query.isLoading ? (
          <div className="loading" role="status">
            {t('library.loading')}
          </div>
        ) : query.error ? (
          <ErrorNotice error={query.error} retry={() => void query.refetch()} />
        ) : docs.length ? (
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
                {docs.map((doc) => (
                  <DocumentRow key={doc.id} doc={doc} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            {scoped.length ? <Search size={30} /> : <Inbox size={30} />}
            <h2>{t(scoped.length ? 'library.noMatch' : 'library.empty')}</h2>
            <p>{t(scoped.length ? 'library.searchHint' : 'library.uploadHint')}</p>
            {scoped.length ? (
              <button
                className="button secondary"
                onClick={() => {
                  setTab('all')
                  setSearch('')
                }}
              >
                {t('library.clear')}
              </button>
            ) : (
              <UploadButton />
            )}
          </div>
        )}
        {!!query.data && !query.error && (
          <div className="table-foot">
            <Files size={14} />
            {t('library.count', { count: docs.length })}
          </div>
        )}
      </section>
    </>
  )
}
