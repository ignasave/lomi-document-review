import type { ExtractionStatus } from '@lomi/contracts/extraction-status';
import { AlertCircle, Check, CircleDashed, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function ExtractionStatusBadge({ state }: { state: ExtractionStatus }) {
  const { t } = useTranslation();
  const Icon = {
    queued: CircleDashed,
    extracting: LoaderCircle,
    extracted: Check,
    failed: AlertCircle,
  }[state];
  return (
    <span className={'status ' + state}>
      <Icon size={12} aria-hidden="true" />
      {t(`status.${state}`)}
    </span>
  );
}
