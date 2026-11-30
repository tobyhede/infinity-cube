import { describe, expect, it } from 'vitest';
import { confirmationReport } from '../src/confirmation-report';

describe('confirmation report', () => {
  const words = { done: 'Copied', failed: 'Not copied' };

  it('reports the latest press with the word for its outcome', () => {
    expect(confirmationReport(1, 1, words, 'copy', 'done')).toEqual({ id: 'copy', word: 'Copied' });
    expect(confirmationReport(1, 1, words, 'copy', 'failed')).toEqual({
      id: 'copy',
      word: 'Not copied',
    });
  });

  it('ignores an overtaken press and an item without report wording', () => {
    expect(confirmationReport(1, 2, words, 'copy', 'done')).toBeNull();
    expect(confirmationReport(1, 1, undefined, 'copy', 'done')).toBeNull();
  });
});
