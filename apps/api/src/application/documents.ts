import type { DocumentType } from '@lomi/contracts/document-type';
import type { ExtractionStatus } from '@lomi/contracts/extraction-status';
import type { UploadAccepted } from '@lomi/contracts/upload-accepted';
import { canRetryExtraction } from '../domain/document.ts';
import { ApplicationError, notFound } from './errors.ts';
import type { InTransaction } from './transaction.ts';

export interface NewDocument {
  type: DocumentType;
  title: string;
  file: Uint8Array;
}

export interface DocumentService {
  createDocument(document: NewDocument): Promise<UploadAccepted>;
  appendVersion(documentId: string, file: Uint8Array): Promise<UploadAccepted>;
  retryVersion(documentId: string, version: number): Promise<UploadAccepted>;
}

// A repository is scoped to one transaction. Locks last until the use case completes.
export interface DocumentRepository {
  insertDocument(type: DocumentType, title: string): Promise<string>;
  lockDocument(documentId: string): Promise<boolean>;
  insertNextVersion(documentId: string, file: Uint8Array): Promise<number>;
  lockVersion(
    documentId: string,
    version: number,
  ): Promise<{ id: string; status: ExtractionStatus } | undefined>;
  requeueVersion(versionId: string): Promise<void>;
}

function accepted(documentId: string, version: number): UploadAccepted {
  return { documentId, version, status: 'queued' };
}

export function createDocumentService(
  inTransaction: InTransaction<DocumentRepository>,
): DocumentService {
  return {
    createDocument({ type, title, file }: NewDocument) {
      return inTransaction(async (repository) => {
        const id = await repository.insertDocument(type, title);
        const version = await repository.insertNextVersion(id, file);
        return accepted(id, version);
      });
    },

    appendVersion(id: string, file: Uint8Array) {
      return inTransaction(async (repository) => {
        if (!(await repository.lockDocument(id)))
          return notFound('DOCUMENT_NOT_FOUND');
        const version = await repository.insertNextVersion(id, file);
        return accepted(id, version);
      });
    },

    retryVersion(id: string, version: number) {
      return inTransaction(async (repository) => {
        // Requeuing a failed successor freezes review of its predecessor.
        if (!(await repository.lockDocument(id)))
          return notFound('VERSION_NOT_FOUND');
        const target = await repository.lockVersion(id, version);
        if (!target) return notFound('VERSION_NOT_FOUND');
        if (!canRetryExtraction(target.status)) {
          throw new ApplicationError('VERSION_NOT_FAILED');
        }
        await repository.requeueVersion(target.id);
        return accepted(id, version);
      });
    },
  };
}
