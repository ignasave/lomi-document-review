import type { DocumentSummary } from '@lomi/contracts/document-summary';
import { CheckCheck, CircleDot, FileStack } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { reviewedCount } from '../presentation';

export function LibraryOverview({
  documents,
}: {
  documents?: DocumentSummary[];
}) {
  const { t } = useTranslation();
  const counts = [
    {
      tone: 'documents',
      label: 'library.documents',
      count: documents?.length,
      Icon: FileStack,
    },
    {
      tone: 'pending',
      label: 'library.pending',
      count: documents?.reduce((sum, doc) => sum + doc.progress.pending, 0),
      Icon: CircleDot,
    },
    {
      tone: 'reviewed',
      label: 'library.reviewed',
      count: documents?.reduce(
        (sum, doc) => sum + reviewedCount(doc.progress),
        0,
      ),
      Icon: CheckCheck,
    },
  ] as const;
  return (
    <section aria-label={t('library.overview')} className="stats">
      {counts.map(({ tone, label, count, Icon }) => (
        <div key={tone} className={'stat-card ' + tone}>
          <span className="stat-label">{t(label)}</span>
          <span className="stat-value">
            {count === undefined ? '—' : t('value.number', { amount: count })}
          </span>
          <span className="stat-icon">
            <Icon size={23} strokeWidth={1.6} />
          </span>
        </div>
      ))}
    </section>
  );
}
