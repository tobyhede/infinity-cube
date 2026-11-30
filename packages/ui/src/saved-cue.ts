export type PersistenceIndicatorState = 'settled' | 'pending' | 'failed' | 'rejected';

export interface SavedCueState {
  readonly observed: PersistenceIndicatorState;
  readonly justSaved: boolean;
}

export function savedCue(last: SavedCueState, observed: PersistenceIndicatorState): SavedCueState {
  if (observed === last.observed) return last;
  return { observed, justSaved: last.observed === 'pending' && observed === 'settled' };
}

export function expireSavedCue(last: SavedCueState): SavedCueState {
  return last.justSaved ? { ...last, justSaved: false } : last;
}
