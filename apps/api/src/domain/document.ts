import type { ExtractionStatus } from '@lomi/contracts/extraction-status';

export function canRetryExtraction(status: ExtractionStatus): boolean {
  return status === 'failed';
}
