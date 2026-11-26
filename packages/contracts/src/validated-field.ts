import { z } from 'zod'
import { evidenceCandidateSchema } from './evidence-candidate.js'

export const validatedFieldSchema = evidenceCandidateSchema

export type ValidatedField = z.infer<typeof validatedFieldSchema>
