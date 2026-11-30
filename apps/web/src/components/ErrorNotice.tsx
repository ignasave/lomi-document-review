import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function ErrorNotice({
  error,
  retry,
}: {
  error: Error;
  retry?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="error-notice">
      <AlertCircle size={17} />
      <span>{error.message}</span>
      {retry && (
        <button type="button" onClick={retry}>
          {t('common.tryAgain')}
        </button>
      )}
    </div>
  );
}
