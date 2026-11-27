import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, CornerUpLeft, Link2, Pencil, Quote } from 'lucide-react'
import type { ReviewField as Field } from '@lomi/contracts/review-field'
import type { ReviewInput } from '@lomi/contracts/review-input'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { api, documentPath, RequestError } from './api'
import { fieldLabel, formatValue, kindOf, parseCorrection, reviewLabel } from './presentation'
import { refreshDocument } from './queries'
import { ErrorNotice } from './shared'

export function ReviewField({
  field,
  id,
  version,
  historical,
}: {
  field: Field
  id: string
  version: number
  historical: boolean
}) {
  const { t } = useTranslation()
  const client = useQueryClient(),
    label = fieldLabel(field.fieldKey),
    kind = kindOf(field.fieldKey)
  const [editing, edit] = useState(false),
    [note, setNote] = useState(''),
    [draft, setDraft] = useState(''),
    [message, setMessage] = useState('')
  const mutation = useMutation({
    mutationFn: (body: ReviewInput) => api.review(field.id, body),
    onSuccess: async () => {
      edit(false)
      await refreshDocument(client, id, version)
    },
  })
  function startEdit() {
    const value = field.effectiveValue
    setDraft(
      value === null
        ? ''
        : kind === 'money' && typeof value === 'number'
          ? (value / 100).toFixed(2)
          : String(value),
    )
    setNote(field.review?.note ?? '')
    setMessage('')
    mutation.reset()
    edit(true)
  }
  function save(e: FormEvent) {
    e.preventDefault()
    try {
      mutation.mutate({
        action: 'correct',
        value: parseCorrection(field.fieldKey, draft),
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      setMessage('')
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('errors.invalid'))
    }
  }
  const inherited = Boolean(field.review?.sourceReviewId)
  const conflictVersion =
    mutation.error instanceof RequestError && mutation.error.code === 'VERSION_NOT_CURRENT'
      ? mutation.error.currentVersion
      : undefined
  const original = field.review?.action === 'correct'
  return (
    <article
      className={'field-card' + (inherited ? ' inherited' : '')}
      aria-label={label}
      data-field={field.fieldKey}
    >
      <div className="field-grid">
        <div className="field-main">
          <div className="field-label">{label}</div>
          <strong className="field-value">{formatValue(field.fieldKey, field.effectiveValue)}</strong>
          {field.review && (
            <span className={'decision' + (inherited ? ' carried' : '')}>
              {inherited ? <Link2 size={12} /> : <Check size={12} />} {reviewLabel(field.review)}
            </span>
          )}
          {original && (
            <details className="model-reading">
              <summary>{t('field.original')}</summary>
              <p>{formatValue(field.fieldKey, field.value)}</p>
            </details>
          )}
          {field.review?.note && (
            <p className="review-note">{t('field.reviewerNote', { note: field.review.note })}</p>
          )}
        </div>
        <div className="evidence">
          <span className="evidence-caption">
            <Quote size={13} />
            {t('field.evidence')}
            {field.page && <span className="page-no">{t('common.page', { page: field.page })}</span>}
          </span>
          {field.quote ? (
            <blockquote>{field.quote}</blockquote>
          ) : (
            <p className="gap-text">{field.gapReason || t('field.missingEvidence')}</p>
          )}
        </div>
      </div>
      {!inherited && field.previous && (
        <div className="previous">
          <CornerUpLeft size={14} />
          <span>{t('field.previous')}</span>
          <b>{formatValue(field.fieldKey, field.previous.value)}</b>
          {field.previous.review?.action === 'correct' ? (
            <>
              {' '}
              ·{' '}
              <Trans
                i18nKey="field.correctedTo"
                components={{
                  amount: <b>{formatValue(field.fieldKey, field.previous.review.effectiveValue)}</b>,
                }}
              />
              {field.previous.review.sourceReviewId && <> · {t('decisions.carried')}</>}
            </>
          ) : (
            <> · {reviewLabel(field.previous.review)}</>
          )}
          {field.previous.review?.note && <> · {field.previous.review.note}</>}
        </div>
      )}
      {!historical && !editing && (
        <div className="field-actions">
          {!field.review && (
            <button
              className="button approve"
              disabled={mutation.isPending}
              onClick={() =>
                mutation.mutate({ action: field.value === null ? 'confirm_absence' : 'approve' })
              }
            >
              <Check size={14} />
              {t(field.value === null ? 'field.confirm' : 'field.approve')}
            </button>
          )}
          <button className="text-button" disabled={mutation.isPending} onClick={startEdit}>
            <Pencil size={13} />
            {t(field.review ? 'field.edit' : 'field.correct')}
          </button>
        </div>
      )}
      {editing && (
        <form className="correction" onSubmit={save}>
          <label>
            {kind === 'money'
              ? t('field.correctedMoney')
              : kind === 'percent'
                ? t('field.correctedPercent')
                : t('field.correctedValue')}
            <input
              autoFocus
              required
              type={kind === 'date' ? 'date' : 'text'}
              inputMode={['money', 'percent', 'number'].includes(kind) ? 'decimal' : undefined}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <label>
            <Trans i18nKey="field.note" components={{ muted: <span className="muted" /> }} />
            <input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {message && (
            <p className="form-error" role="alert">
              {message}
            </p>
          )}
          <div className="field-actions">
            <button className="button primary" disabled={mutation.isPending || historical}>
              {t('field.save')}
            </button>
            <button type="button" className="text-button" onClick={() => edit(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}
      {mutation.error && <ErrorNotice error={mutation.error} />}
      {conflictVersion && (
        <Link className="open-current" to={documentPath(id) + '/versions/' + conflictVersion}>
          {t('common.currentLink')}
        </Link>
      )}
    </article>
  )
}
