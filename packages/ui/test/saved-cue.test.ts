import { describe, expect, it } from 'vitest';
import { expireSavedCue, savedCue, type SavedCueState } from '../src/saved-cue';

describe('saved cue', () => {
  it('shows the cue only when pending persistence settles', () => {
    const pending: SavedCueState = { observed: 'pending', justSaved: false };
    expect(savedCue(pending, 'settled')).toEqual({ observed: 'settled', justSaved: true });
    expect(savedCue(pending, 'failed')).toEqual({ observed: 'failed', justSaved: false });
    expect(savedCue({ observed: 'failed', justSaved: false }, 'settled')).toEqual({
      observed: 'settled',
      justSaved: false,
    });
  });

  it('keeps state identity until the observation changes or the cue expires', () => {
    const saved: SavedCueState = { observed: 'settled', justSaved: true };
    expect(savedCue(saved, 'settled')).toBe(saved);
    expect(savedCue(saved, 'pending')).toEqual({ observed: 'pending', justSaved: false });
    const expired = expireSavedCue(saved);
    expect(expired).toEqual({ observed: 'settled', justSaved: false });
    expect(expireSavedCue(expired)).toBe(expired);
  });
});
