import { db } from '@lomi/db/client';
import { createDocumentService } from './application/documents.ts';
import { createReviewService } from './application/reviews.ts';
import { createDocumentQueries } from './infrastructure/postgres/document-queries.ts';
import { createDocumentRepository } from './infrastructure/postgres/document-repository.ts';
import { createReviewRepository } from './infrastructure/postgres/review-repository.ts';

export function createApiServices(database = db) {
  return {
    documents: createDocumentService((work) =>
      database.transaction((tx) => work(createDocumentRepository(tx))),
    ),
    reviews: createReviewService((work) =>
      database.transaction((tx) => work(createReviewRepository(tx))),
    ),
    documentQueries: createDocumentQueries(database),
  };
}
