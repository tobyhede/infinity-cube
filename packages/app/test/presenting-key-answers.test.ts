import { describe, expect, it } from 'vitest';
import { presentingKeyAnswers } from '../src/presenting-commands';

describe('presenting key answers', () => {
  it('provides a key answer for each traversal command in command order', () => {
    const noop = () => undefined;
    const answers = presentingKeyAnswers({
      advance: noop,
      retreat: noop,
      returnToStart: noop,
      selectBranch: noop,
      exitPresenting: noop,
      openNotes: noop,
      toggleNotes: noop,
    });
    expect(answers.map(({ id }) => id)).toEqual([
      'presenting.advance',
      'presenting.retreat',
      'presenting.returnToStart',
      'presenting.previousBranch',
      'presenting.nextBranch',
      'presenting.exitPresenting',
      'presenting.openNotes',
      'presenting.toggleNotes',
    ]);
  });
});
