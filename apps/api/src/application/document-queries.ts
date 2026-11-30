import type { DocumentDetail } from '@lomi/contracts/document-detail';
import type { DocumentSummary } from '@lomi/contracts/document-summary';
import type { ExtractionStatus } from '@lomi/contracts/extraction-status';
import type { ReviewProgress } from '@lomi/contracts/review-progress';

type DocumentProgress = ReviewProgress & {
  version: number;
  status: ExtractionStatus;
};

export interface DocumentQueries {
  listDocuments(): Promise<DocumentSummary[]>;
  readProgress(documentId: string): Promise<DocumentProgress | undefined>;
  readDetail(
    documentId: string,
    version?: number,
  ): Promise<DocumentDetail | undefined>;
}
