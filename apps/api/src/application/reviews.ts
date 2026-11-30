import type { ReviewResult } from '@lomi/contracts/review-result';
import {
  decideReview,
  type ManualReview,
  type ReviewableField,
  type ReviewDecision,
} from '../domain/review.ts';
import { ApplicationError, notFound } from './errors.ts';
import type { InTransaction } from './transaction.ts';

export interface ReviewService {
  reviewValue(valueId: string, decision: ReviewDecision): Promise<ReviewResult>;
}

export interface ReviewRepository {
  lockFieldDocument(
    valueId: string,
  ): Promise<
    (ReviewableField & { documentId: string; version: number }) | undefined
  >;
  currentVersion(documentId: string): Promise<number>;
  saveReview(valueId: string, review: ManualReview): Promise<void>;
}

export function createReviewService(
  inTransaction: InTransaction<ReviewRepository>,
): ReviewService {
  return {
    reviewValue(
      valueId: string,
      decision: ReviewDecision,
    ): Promise<ReviewResult> {
      return inTransaction(async (repository) => {
        const field = await repository.lockFieldDocument(valueId);
        if (!field) return notFound('FIELD_NOT_FOUND');
        const currentVersion = await repository.currentVersion(
          field.documentId,
        );
        if (currentVersion !== field.version) {
          throw new ApplicationError('VERSION_NOT_CURRENT', currentVersion);
        }
        const review = decideReview(field, decision);
        if (!review) {
          throw new ApplicationError('INVALID_REVIEW');
        }
        await repository.saveReview(valueId, review);
        return {
          valueId,
          action: review.action,
          effectiveValue: review.correctedValue ?? field.value,
          note: review.note,
          sourceReviewId: null,
        };
      });
    },
  };
}
