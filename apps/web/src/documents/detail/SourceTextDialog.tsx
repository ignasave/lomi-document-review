import { useTranslation } from 'react-i18next';
import { Dialog } from '../../components/Dialog';

interface SourceTextDialogProps {
  pages: string[];
  version: number;
  onClose: () => void;
}

export function SourceTextDialog({
  pages,
  version,
  onClose,
}: SourceTextDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog title={t('detail.sourceVersion', { version })} onClose={onClose}>
      <div className="page-list">
        {pages.map((page, index) => (
          <section key={index}>
            <h3>{t('common.page', { page: index + 1 })}</h3>
            <pre>{page}</pre>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
