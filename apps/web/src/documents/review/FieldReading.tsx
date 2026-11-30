import type { ReviewField } from '@lomi/contracts/review-field';
import { Check, CornerUpLeft, Link2, Quote } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { formatValue, reviewLabel } from '../presentation';

function PreviousReading({
  previous,
}: {
  previous: NonNullable<ReviewField['previous']>;
}) {
  const { t } = useTranslation();
  const { fieldType, value, review, version, page, quote } = previous;
  return (
    <div className="previous">
      <CornerUpLeft size={14} />
      <span>{t('field.previous', { version })}</span>
      <b>{formatValue(fieldType, value)}</b>
      {review?.action === 'correct' ? (
        <>
          {' '}
          ·{' '}
          <Trans
            i18nKey="field.correctedTo"
            components={{
              amount: <b>{formatValue(fieldType, review.effectiveValue)}</b>,
            }}
          />
          {review.sourceReviewId && <> · {t('decisions.carried')}</>}
        </>
      ) : (
        <> · {reviewLabel(review)}</>
      )}
      {review?.note && <> · {review.note}</>}
      {quote && (
        <div className="previous-evidence">
          <span>
            {t('field.evidence')}
            {page && <> · {t('common.page', { page })}</>}
          </span>
          <blockquote>{quote}</blockquote>
        </div>
      )}
    </div>
  );
}

export function FieldReading({
  field,
  label,
}: {
  field: ReviewField;
  label: string;
}) {
  const { t } = useTranslation();
  const { fieldType, review, previous } = field;
  const inherited = Boolean(review?.sourceReviewId);
  return (
    <>
      <div className="field-grid">
        <div className="field-main">
          <div className="field-label">{label}</div>
          <strong className="field-value">
            {formatValue(fieldType, field.effectiveValue)}
          </strong>
          {review && (
            <span className={'decision' + (inherited ? ' carried' : '')}>
              {inherited ? <Link2 size={12} /> : <Check size={12} />}{' '}
              {reviewLabel(review)}
            </span>
          )}
          {review?.action === 'correct' && (
            <details className="model-reading">
              <summary>{t('field.original')}</summary>
              <p>{formatValue(fieldType, field.value)}</p>
            </details>
          )}
          {review?.note && (
            <p className="review-note">
              {t('field.reviewerNote', { note: review.note })}
            </p>
          )}
        </div>
        <div className="evidence">
          <span className="evidence-caption">
            <Quote size={13} />
            {t('field.evidence')}
            {field.page && (
              <span className="page-no">
                {t('common.page', { page: field.page })}
              </span>
            )}
          </span>
          {field.quote ? (
            <blockquote>{field.quote}</blockquote>
          ) : (
            <p className="gap-text">
              {field.gapReason || t('field.missingEvidence')}
            </p>
          )}
        </div>
      </div>
      {!inherited && previous && <PreviousReading previous={previous} />}
    </>
  );
}
