import { expect, it, vi } from 'vitest';
import {
  createDocumentService,
  type DocumentRepository,
} from '../src/application/documents.ts';

it.each(['queued', 'extracting', 'extracted'] as const)(
  'rejects a retry for a %s version without writing a new extraction cycle',
  async (status) => {
    const repository: DocumentRepository = {
      insertDocument: vi.fn(),
      lockDocument: vi.fn().mockResolvedValue(true),
      insertNextVersion: vi.fn(),
      lockVersion: vi.fn().mockResolvedValue({ id: 'version-id', status }),
      requeueVersion: vi.fn(),
    };
    const service = createDocumentService((work) => work(repository));

    await expect(service.retryVersion('document-id', 2)).rejects.toMatchObject({
      code: 'VERSION_NOT_FAILED',
    });
    expect(repository.lockVersion).toHaveBeenCalledWith('document-id', 2);
    expect(repository.requeueVersion).not.toHaveBeenCalled();
  },
);
