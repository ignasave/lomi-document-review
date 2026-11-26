import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { apiErrorBodySchema } from '@lomi/contracts/api-error-body'
import { reviewInputSchema } from '@lomi/contracts/review-input'
import { reviewResultSchema } from '@lomi/contracts/review-result'
import { errors } from '../errors.js'
import { reviewValue } from '../reviews.js'

const reviewRoutes: FastifyPluginAsyncZod = async (api) => {
  api.post(
    '/values/:id/review',
    {
      schema: {
        summary: 'Approve, correct or confirm a gap',
        params: z.object({ id: z.uuid() }),
        body: reviewInputSchema,
        response: { 200: reviewResultSchema, ...errors, 409: apiErrorBodySchema },
      },
    },
    async (req) => reviewValue(req.params.id, req.body),
  )
}

export default reviewRoutes
