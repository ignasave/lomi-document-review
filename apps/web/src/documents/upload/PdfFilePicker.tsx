import { FileUp } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface PdfFilePickerProps {
  file: File | null;
  onChange: (file: File | null) => void;
}

export function PdfFilePicker({ file, onChange }: PdfFilePickerProps) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  return (
    <label
      className={'dropzone' + (dragging ? ' dragging' : '')}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        onChange(e.dataTransfer.files.item(0));
      }}
    >
      <FileUp size={25} />
      <strong>{file ? file.name : t('upload.choose')}</strong>
      <span>{t(file ? 'upload.change' : 'upload.limit')}</span>
      <input
        aria-label={t('upload.file')}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => onChange(e.target.files?.item(0) ?? null)}
      />
    </label>
  );
}
