import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, CornerUpLeft, Link2, Pencil, Quote } from 'lucide-react'
import type { ReviewField as Field } from '@lomi/contracts/review-field'
import type { ReviewInput } from '@lomi/contracts/review-input'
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
      setMessage(err instanceof Error ? err.message : 'Enter a valid value.')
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
              {inherited && original ? ' · Correction' : ''}
            </span>
          )}
          {original && (
            <details className="model-reading">
              <summary>View original extraction</summary>
              <p>{formatValue(field.fieldKey, field.value)}</p>
            </details>
          )}
          {field.review?.note && <p className="review-note">Reviewer note · {field.review.note}</p>}
        </div>
        <div className="evidence">
          <span className="evidence-caption">
            <Quote size={13} />
            Source evidence{field.page && <span className="page-no">Page {field.page}</span>}
          </span>
          {field.quote ? (
            <blockquote>{field.quote}</blockquote>
          ) : (
            <p className="gap-text">{field.gapReason || 'This field has no supporting passage.'}</p>
          )}
        </div>
      </div>
      {!inherited && field.previous && (
        <div className="previous">
          <CornerUpLeft size={14} />
          <span>Previous version</span>
          <b>{formatValue(field.fieldKey, field.previous.value)}</b>
          {field.previous.review?.action === 'correct' ? (
            <>
              {' '}
              · Corrected to <b>{formatValue(field.fieldKey, field.previous.review.effectiveValue)}</b>
              {field.previous.review.sourceReviewId && ' · Carried over'}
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
              {field.value === null ? 'Confirm absence' : 'Approve'}
            </button>
          )}
          <button className="text-button" disabled={mutation.isPending} onClick={startEdit}>
            <Pencil size={13} />
            {field.review ? 'Edit decision' : 'Correct value'}
          </button>
        </div>
      )}
      {editing && (
        <form className="correction" onSubmit={save}>
          <label>
            Corrected value{kind === 'money' ? ' (USD)' : kind === 'percent' ? ' (%)' : ''}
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
            Note <span className="muted">(optional)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {message && (
            <p className="form-error" role="alert">
              {message}
            </p>
          )}
          <div className="field-actions">
            <button className="button primary" disabled={mutation.isPending || historical}>
              Save correction
            </button>
            <button type="button" className="text-button" onClick={() => edit(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {mutation.error && <ErrorNotice error={mutation.error} />}
      {conflictVersion && (
        <Link className="open-current" to={documentPath(id) + '/versions/' + conflictVersion}>
          Open current version
        </Link>
      )}
    </article>
  )
}
