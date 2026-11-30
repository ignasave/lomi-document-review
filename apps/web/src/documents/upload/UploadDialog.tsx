import {
  documentTypeValues,
  type DocumentType,
} from '@lomi/contracts/document-type';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Dialog } from '../../components/Dialog';
import { ErrorNotice } from '../../components/ErrorNotice';
import { api, documentPath } from '../api';
import { refreshDocument } from '../queries';
import { PdfFilePicker } from './PdfFilePicker';

export function UploadDialog({
  id,
  onClose,
}: {
  id?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState<DocumentType>('invoice');
  const [message, setMessage] = useState('');
  const mutation = useMutation({
    mutationFn: (pdf: File) => api.upload(pdf, id ? { id } : { type }),
    onSuccess: async ({ documentId }) => {
      await refreshDocument(client, documentId);
      navigate(documentPath(documentId));
      onClose();
    },
  });
  const choose = (pdf: File | null) => {
    setMessage('');
    if (pdf && pdf.size > 10 * 1024 * 1024) {
      setFile(null);
      setMessage(t('upload.tooLarge'));
      return;
    }
    setFile(pdf);
  };
  return (
    <Dialog
      title={t(id ? 'upload.version' : 'upload.document')}
      onClose={onClose}
    >
      <form
        className="upload-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!file) {
            setMessage(t('upload.required'));
            return;
          }
          mutation.mutate(file);
        }}
      >
        {!id && (
          <label>
            {t('upload.type')}
            <select
              value={type}
              onChange={(e) => setType(e.target.value as DocumentType)}
            >
              {documentTypeValues.map((type) => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        <PdfFilePicker file={file} onChange={choose} />
        {message && (
          <p className="form-error" role="alert">
            {message}
          </p>
        )}
        {mutation.error && <ErrorNotice error={mutation.error} />}
        <div className="dialog-actions">
          <button className="button secondary" type="button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="button primary" disabled={mutation.isPending}>
            {t(mutation.isPending ? 'upload.uploading' : 'upload.submit')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
