import { z } from 'zod';

export const versionJobSchema = z.object({
  versionId: z.string().min(1),
});

export type VersionJob = z.infer<typeof versionJobSchema>;
