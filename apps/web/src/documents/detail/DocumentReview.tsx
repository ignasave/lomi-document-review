import type { DocumentDetail } from '@lomi/contracts/document-detail';
import { CheckCheck, CircleDot } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { ProgressTrack } from '../../components/ProgressTrack';
import { ReviewField } from '../review/ReviewField';

export function DocumentReview({
  document,
  historical,
}: {
  document: DocumentDetail;
  historical: boolean;
}) {
  const { t } = useTranslation();
  const pending = document.fields.filter((field) => !field.review);
  const reviewed = document.fields.filter((field) => field.review);
  const groups = [
    {
      headingId: 'pending-heading',
      title: t('common.needsReview'),
      Icon: CircleDot,
      fields: pending,
      empty: (
        <div className="all-reviewed">
          <CheckCheck size={17} />
          {t('detail.allReviewed')}
        </div>
      ),
    },
    {
      headingId: 'reviewed-heading',
      title: t('common.reviewed'),
      Icon: CheckCheck,
      fields: reviewed,
      empty: <p className="group-empty">{t('detail.noReviews')}</p>,
    },
  ];

  return (
    <>
      <section className="review-overview" aria-label={t('common.progress')}>
        <div className="review-count">
          <span>{t('common.progress')}</span>
          <strong>
            <Trans
              i18nKey="detail.reviewedCount"
              count={document.fields.length}
              values={{ reviewed: reviewed.length }}
              components={{ secondary: <span /> }}
            />
          </strong>
        </div>
        <ProgressTrack
          completed={reviewed.length}
          total={document.fields.length}
        />
      </section>
      {groups.map(({ headingId, title, Icon, fields, empty }) => (
        <section
          key={headingId}
          aria-labelledby={headingId}
          className="review-group"
        >
          <h2 id={headingId}>
            <Icon size={18} /> {title}{' '}
            <span>{t('value.number', { amount: fields.length })}</span>
          </h2>
          {fields.length
            ? fields.map((field) => (
                <ReviewField
                  key={field.id}
                  field={field}
                  id={document.id}
                  version={document.version}
                  historical={historical}
                />
              ))
            : empty}
        </section>
      ))}
    </>
  );
}
