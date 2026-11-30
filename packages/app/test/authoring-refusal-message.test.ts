import { describe, expect, it } from 'vitest';
import { authoringRefusalMessage } from '../src/authoring-refusal';

describe('authoring refusal message', () => {
  it('answers with the refusal message when an Edit is refused', () => {
    expect(
      authoringRefusalMessage({
        kind: 'refused',
        refusal: { code: 'resource-title-required' },
      }),
    ).toBe('A Resource title is required.');
  });

  it('has no message for other Edit outcomes', () => {
    expect(authoringRefusalMessage({ kind: 'completed' })).toBeNull();
    expect(authoringRefusalMessage({ kind: 'unchanged' })).toBeNull();
    expect(authoringRefusalMessage({ kind: 'queued' })).toBeNull();
  });
});
