import { zodResolver } from '@hookform/resolvers/zod';
import { documentTypeValues } from '@lomi/contracts/document-type';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useRef } from 'react';
import { useController, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Dialog } from '../../components/Dialog';
import { ErrorNotice } from '../../components/ErrorNotice';
import { api, documentPath } from '../api';
import { refreshDocument } from '../queries';
import { PdfFilePicker } from './PdfFilePicker';
import { uploadFormSchema, type UploadFormValues } from './upload-schema';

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
  const typeErrorId = useId();
  const uploading = useRef(false);
  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(uploadFormSchema),
    defaultValues: { type: 'invoice', file: null },
    mode: 'onChange',
  });
  const { field: file } = useController({ control, name: 'file' });
  const mutation = useMutation({
    mutationFn: ({ file, type }: UploadFormValues) =>
      api.upload(file, id ? { id } : { type }),
    onSuccess: async ({ documentId }) => {
      await refreshDocument(client, documentId);
      navigate(documentPath(documentId));
      onClose();
    },
    onSettled: () => {
      uploading.current = false;
    },
  });
  function upload(values: UploadFormValues) {
    if (uploading.current) return;
    uploading.current = true;
    mutation.mutate(values);
  }
  return (
    <Dialog
      title={t(id ? 'upload.version' : 'upload.document')}
      onClose={onClose}
    >
      <form className="upload-form" onSubmit={handleSubmit(upload)}>
        {!id && (
          <label>
            {t('upload.type')}
            <select
              {...register('type')}
              aria-invalid={!!errors.type}
              aria-describedby={errors.type ? typeErrorId : undefined}
            >
              {documentTypeValues.map((type) => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {errors.type && (
          <p id={typeErrorId} className="form-error" role="alert">
            {t('upload.invalidType')}
          </p>
        )}
        <PdfFilePicker {...file} error={errors.file?.message} />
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
