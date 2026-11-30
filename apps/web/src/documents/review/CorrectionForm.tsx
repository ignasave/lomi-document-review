import { useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { centsToDollars } from '@lomi/contracts/money';
import type { ReviewField } from '@lomi/contracts/review-field';
import type { ReviewInput } from '@lomi/contracts/review-input';
import { parseCorrection } from '../presentation';

interface CorrectionFormProps {
  field: ReviewField;
  saveDisabled: boolean;
  onSave: (correction: Extract<ReviewInput, { action: 'correct' }>) => void;
  onCancel: () => void;
}

export function CorrectionForm({
  field,
  saveDisabled,
  onSave,
  onCancel,
}: CorrectionFormProps) {
  const { t } = useTranslation();
  const { fieldType } = field;
  const [draft, setDraft] = useState(() => {
    const value = field.effectiveValue;
    if (value === null) return '';
    if (fieldType === 'money' && typeof value === 'number')
      return centsToDollars(value);
    return String(value);
  });
  const [note, setNote] = useState(field.review?.note ?? '');
  const [message, setMessage] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveDisabled) return;
    try {
      const value = parseCorrection(fieldType, draft);
      const trimmedNote = note.trim();
      onSave({
        action: 'correct',
        value,
        ...(trimmedNote && { note: trimmedNote }),
      });
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('errors.invalid'));
    }
  }

  return (
    <form className="correction" onSubmit={submit}>
      <label>
        {fieldType === 'money'
          ? t('field.correctedMoney')
          : fieldType === 'percent'
            ? t('field.correctedPercent')
            : t('field.correctedValue')}
        <input
          autoFocus
          required
          type={fieldType === 'date' ? 'date' : 'text'}
          inputMode={
            ['money', 'percent', 'number'].includes(fieldType)
              ? 'decimal'
              : undefined
          }
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </label>
      <label>
        <Trans
          i18nKey="field.note"
          components={{ muted: <span className="muted" /> }}
        />
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      {message && (
        <p className="form-error" role="alert">
          {message}
        </p>
      )}
      <div className="field-actions">
        <button className="button primary" disabled={saveDisabled}>
          {t('field.save')}
        </button>
        <button type="button" className="text-button" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
