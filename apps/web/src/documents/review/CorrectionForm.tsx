import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { centsToDollars } from '@lomi/contracts/money';
import type { ReviewField } from '@lomi/contracts/review-field';
import type { ReviewInput } from '@lomi/contracts/review-input';
import { correctionFormSchema } from './correction-schema';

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
  const { fieldType, effectiveValue } = field;
  const errorId = useId();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(correctionFormSchema(fieldType)),
    defaultValues: {
      value:
        fieldType === 'money' && typeof effectiveValue === 'number'
          ? centsToDollars(effectiveValue)
          : String(effectiveValue ?? ''),
      note: field.review?.note ?? '',
    },
  });
  const submit = handleSubmit(({ value, note }) => {
    if (!saveDisabled)
      onSave({ action: 'correct', value, ...(note && { note }) });
  });

  return (
    <form className="correction" noValidate onSubmit={submit}>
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
          aria-invalid={errors.value ? true : undefined}
          aria-describedby={errors.value ? errorId : undefined}
          {...register('value')}
        />
      </label>
      {errors.value && (
        <p id={errorId} className="form-error" role="alert">
          {errors.value.message}
        </p>
      )}
      <label>
        <Trans
          i18nKey="field.note"
          components={{ muted: <span className="muted" /> }}
        />
        <input {...register('note')} />
      </label>
      <div className="field-actions">
        <button
          className="button primary"
          disabled={saveDisabled || isSubmitting}
        >
          {t('field.save')}
        </button>
        <button type="button" className="text-button" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
