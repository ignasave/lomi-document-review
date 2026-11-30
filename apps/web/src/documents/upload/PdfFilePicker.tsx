import { FileUp } from 'lucide-react';
import { useId, useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';

interface PdfFilePickerProps {
  value: File | null;
  name: string;
  ref: Ref<HTMLInputElement>;
  onChange: (file: File | null) => void;
  onBlur: () => void;
  error?: string;
}

export function PdfFilePicker({
  value,
  name,
  ref,
  onChange,
  onBlur,
  error,
}: PdfFilePickerProps) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const errorId = useId();
  return (
    <>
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
        <strong>{value ? value.name : t('upload.choose')}</strong>
        <span>{t(value ? 'upload.change' : 'upload.limit')}</span>
        <input
          name={name}
          ref={ref}
          aria-label={t('upload.file')}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => onChange(e.target.files?.item(0) ?? null)}
          onBlur={onBlur}
        />
      </label>
      {error && (
        <p id={errorId} className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
