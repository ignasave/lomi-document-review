import { z } from 'zod';

export const uploadAcceptedSchema = z.object({
  documentId: z.string().min(1),
  version: z.number().int().positive(),
  status: z.literal('queued'),
});

export type UploadAccepted = z.infer<typeof uploadAcceptedSchema>;
