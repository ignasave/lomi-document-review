import { describe, expect, it, vi } from 'vitest';
import {
  createReviewService,
  type ReviewRepository,
} from '../src/application/reviews.ts';
import { decideReview } from '../src/domain/review.ts';

describe('manual review rules', () => {
  it('accepts a calendar date and rejects a rolled-over day and fractional cents', () => {
    const date = { type: 'date', value: null } as const;
    expect(
      decideReview(date, { action: 'correct', value: '2024-02-29' })
        ?.correctedValue,
    ).toBe('2024-02-29');
    expect(
      decideReview(date, { action: 'correct', value: '2023-02-29' }),
    ).toBeUndefined();
    expect(
      decideReview(
        { type: 'money', value: null },
        { action: 'correct', value: 3.5 },
      ),
    ).toBeUndefined();
  });
});

describe('reviewing the current document version', () => {
  function setup(currentVersion: number) {
    const repository = {
      lockFieldDocument: vi.fn(async () => ({
        documentId: 'doc',
        version: 1,
        type: 'money' as const,
        value: 100,
      })),
      currentVersion: vi.fn(async () => currentVersion),
      saveReview: vi.fn<ReviewRepository['saveReview']>(async () => {}),
    } satisfies ReviewRepository;
    return {
      repository,
      service: createReviewService((work) => work(repository)),
    };
  }

  it('saves a zero correction and its note through the transaction repository', async () => {
    const { service, repository } = setup(1);
    const result = await service.reviewValue('field', {
      action: 'correct',
      value: 0,
      note: 'Paid',
    });
    expect(repository.saveReview).toHaveBeenCalledWith('field', {
      action: 'correct',
      correctedValue: 0,
      note: 'Paid',
    });
    expect(result).toEqual({
      valueId: 'field',
      action: 'correct',
      effectiveValue: 0,
      note: 'Paid',
      sourceReviewId: null,
    });
  });

  it('rejects a historical version before applying a decision', async () => {
    const { service, repository } = setup(2);
    await expect(
      service.reviewValue('field', { action: 'confirm_absence' }),
    ).rejects.toMatchObject({
      code: 'VERSION_NOT_CURRENT',
      currentVersion: 2,
    });
    expect(repository.lockFieldDocument).toHaveBeenCalledWith('field');
    expect(repository.currentVersion).toHaveBeenCalledWith('doc');
    expect(repository.saveReview).not.toHaveBeenCalled();
  });
});
