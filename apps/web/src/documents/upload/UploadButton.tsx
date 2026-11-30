import { ArrowUpFromLine } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UploadDialog } from './UploadDialog';

export function UploadButton({ id }: { id?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="button primary" onClick={() => setOpen(true)}>
        <ArrowUpFromLine size={16} />
        {t(id ? 'upload.version' : 'upload.document')}
      </button>
      {open && <UploadDialog id={id} onClose={() => setOpen(false)} />}
    </>
  );
}
