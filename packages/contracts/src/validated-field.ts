import { z } from 'zod';
import { evidenceCandidateSchema } from './evidence-candidate.ts';

export const validatedFieldSchema = evidenceCandidateSchema;

export type ValidatedField = z.infer<typeof validatedFieldSchema>;
