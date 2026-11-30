import { documentTypeSchema } from '@lomi/contracts/document-type';
import { MAX_PDF_BYTES, pdfMediaTypes } from '@lomi/contracts/upload-limits';
import { z } from 'zod';
import { i18n } from '../../i18n';

export const uploadFormSchema = z.object({
  type: documentTypeSchema,
  file: z
    .file()
    .max(MAX_PDF_BYTES, { error: () => i18n.t('upload.tooLarge') })
    .mime([...pdfMediaTypes, ''], { error: () => i18n.t('upload.pdfOnly') })
    .nullable()
    .refine((file) => file !== null, {
      error: () => i18n.t('upload.required'),
    }),
});

export type UploadFormValues = z.output<typeof uploadFormSchema>;
