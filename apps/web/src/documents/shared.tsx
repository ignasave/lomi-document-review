import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowUpFromLine,
  Check,
  CircleDashed,
  FileUp,
  LoaderCircle,
  RefreshCw,
  X,
} from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { documentTypeValues, type DocumentType } from '@lomi/contracts/document-type'
import type { ExtractionStatus } from '@lomi/contracts/extraction-status'
import { api, documentPath } from './api'
import { refreshDocument } from './queries'
import { typeLabels } from './presentation'

export function Status({ state }: { state: ExtractionStatus }) {
  const Icon = { queued: CircleDashed, extracting: LoaderCircle, extracted: Check, failed: AlertCircle }[
    state
  ]
  return (
    <span className={'status ' + state}>
      <Icon size={12} aria-hidden="true" />
      {state[0].toUpperCase() + state.slice(1)}
    </span>
  )
}
export function ErrorNotice({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div role="alert" className="error-notice">
      <AlertCircle size={17} />
      <span>{error.message}</span>
      {retry && (
        <button type="button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  )
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    el?.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="dialog-head">
        <h2>{title}</h2>
        <button className="icon-button" type="button" aria-label="Close dialog" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function UploadButton({ id }: { id?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="button primary" onClick={() => setOpen(true)}>
        <ArrowUpFromLine size={16} />
        {id ? 'Upload new version' : 'Upload document'}
      </button>
      {open && <UploadDialog id={id} close={() => setOpen(false)} />}
    </>
  )
}
function UploadDialog({ id, close }: { id?: string; close: () => void }) {
  const client = useQueryClient(),
    navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null),
    [type, setType] = useState<DocumentType>('invoice')
  const [message, setMessage] = useState(''),
    [drag, setDrag] = useState(false)
  const mutation = useMutation({
    mutationFn: (pdf: File) => api.upload(pdf, id ? { id } : { type }),
    onSuccess: async ({ documentId, version }) => {
      await refreshDocument(client, documentId, version)
      navigate(documentPath(documentId))
      close()
    },
  })
  const choose = (pdf: File | null) => {
    setMessage('')
    if (pdf && pdf.size > 10 * 1024 * 1024) {
      setFile(null)
      setMessage('Choose a PDF smaller than or equal to 10 MiB.')
      return
    }
    setFile(pdf)
  }
  return (
    <Dialog title={id ? 'Upload new version' : 'Upload document'} close={close}>
      <form
        className="upload-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!file) {
            setMessage('Choose a PDF to upload.')
            return
          }
          mutation.mutate(file)
        }}
      >
        {!id && (
          <label>
            Document type
            <select value={type} onChange={(e) => setType(e.target.value as DocumentType)}>
              {documentTypeValues.map((t) => (
                <option key={t} value={t}>
                  {typeLabels[t]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label
          className={'dropzone' + (drag ? ' dragging' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            choose(e.dataTransfer.files.item(0))
          }}
        >
          <FileUp size={25} />
          <strong>{file ? file.name : 'Choose a PDF or drop it here'}</strong>
          <span>{file ? 'Choose a different file' : 'PDF documents up to 10 MiB'}</span>
          <input
            aria-label="PDF file"
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => choose(e.target.files?.item(0) ?? null)}
          />
        </label>
        {message && (
          <p className="form-error" role="alert">
            {message}
          </p>
        )}
        {mutation.error && <ErrorNotice error={mutation.error} />}
        <div className="dialog-actions">
          <button className="button secondary" type="button" onClick={close}>
            Cancel
          </button>
          <button className="button primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'Uploading…' : 'Upload PDF'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function RetryExtraction({ id, version }: { id: string; version: number }) {
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => api.retry(id, version),
    onSuccess: () => refreshDocument(client, id, version),
  })
  return (
    <span className="retry">
      <button className="text-button" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
        <RefreshCw size={14} />
        {mutation.isPending ? 'Retrying…' : 'Retry extraction'}
      </button>
      {mutation.error && <small role="alert">{mutation.error.message}</small>}
    </span>
  )
}
