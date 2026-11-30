import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { apiErrorBodySchema } from '@lomi/contracts/api-error-body';
import { reviewInputSchema } from '@lomi/contracts/review-input';
import { reviewResultSchema } from '@lomi/contracts/review-result';
import { errors } from '../errors.ts';
import type { ReviewService } from '../application/reviews.ts';

export interface ReviewRoutesOptions {
  reviews: ReviewService;
}

const reviewRoutes: FastifyPluginAsyncZod<ReviewRoutesOptions> = async (
  api,
  { reviews },
) => {
  api.post(
    '/values/:id/review',
    {
      schema: {
        summary: 'Approve, correct or confirm a gap',
        params: z.object({ id: z.uuid() }),
        body: reviewInputSchema,
        response: {
          200: reviewResultSchema,
          ...errors,
          409: apiErrorBodySchema,
        },
      },
    },
    async (req) => reviews.reviewValue(req.params.id, req.body),
  );
};

export default reviewRoutes;
