import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil } from 'lucide-react';
import type { ReviewField as Field } from '@lomi/contracts/review-field';
import type { ReviewInput } from '@lomi/contracts/review-input';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ErrorNotice } from '../../components/ErrorNotice';
import { api, documentPath, RequestError } from '../api';
import { fieldLabel } from '../presentation';
import { refreshDocument } from '../queries';
import { CorrectionForm } from './CorrectionForm';
import { FieldReading } from './FieldReading';

interface ReviewFieldProps {
  field: Field;
  id: string;
  version: number;
  historical: boolean;
}

export function ReviewField({
  field,
  id,
  version,
  historical,
}: ReviewFieldProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const mutationKey = ['review', field.id] as const;
  const mutation = useMutation({
    mutationKey,
    mutationFn: (body: ReviewInput) => api.review(field.id, body),
    onSuccess: async () => {
      setEditing(false);
      await refreshDocument(client, id, version);
    },
  });
  const label = fieldLabel(field.fieldKey);
  const conflictVersion =
    mutation.error instanceof RequestError &&
    mutation.error.code === 'VERSION_NOT_CURRENT'
      ? mutation.error.currentVersion
      : undefined;

  function startEditing() {
    mutation.reset();
    setEditing(true);
  }

  function saveReview(body: ReviewInput) {
    if (client.isMutating({ mutationKey, exact: true }) === 0)
      mutation.mutate(body);
  }

  return (
    <article
      className={
        'field-card' + (field.review?.sourceReviewId ? ' inherited' : '')
      }
      aria-label={label}
      data-field={field.fieldKey}
    >
      <FieldReading field={field} label={label} />
      {!historical && !editing && (
        <div className="field-actions">
          {!field.review && (
            <button
              className="button approve"
              disabled={mutation.isPending}
              onClick={() =>
                saveReview({
                  action: field.value === null ? 'confirm_absence' : 'approve',
                })
              }
            >
              <Check size={14} />
              {t(field.value === null ? 'field.confirm' : 'field.approve')}
            </button>
          )}
          <button
            className="text-button"
            disabled={mutation.isPending}
            onClick={startEditing}
          >
            <Pencil size={13} />
            {t(field.review ? 'field.edit' : 'field.correct')}
          </button>
        </div>
      )}
      {editing && (
        <CorrectionForm
          field={field}
          saveDisabled={mutation.isPending || historical}
          onSave={saveReview}
          onCancel={() => setEditing(false)}
        />
      )}
      {mutation.error && <ErrorNotice error={mutation.error} />}
      {conflictVersion && (
        <Link
          className="open-current"
          to={documentPath(id) + '/versions/' + conflictVersion}
        >
          {t('common.currentLink')}
        </Link>
      )}
    </article>
  );
}
