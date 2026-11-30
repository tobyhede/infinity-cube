import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { liveSpaceTargets, referencedComposedSpaces } from '../src/live-space-targets';
import { openDerivationSpace } from './app-derivation-fixtures';

describe('live Space targets', () => {
  it('overlays a composed target without removing other stored targets', () => {
    const first = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
    const second = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
    const storedFirst = { id: first, title: 'Stored', maps: [] };
    const storedSecond = { id: second, title: 'Closed', maps: [] };
    const liveFirst = { ...storedFirst, title: 'Working' };
    const stored = new Map([
      [first, storedFirst],
      [second, storedSecond],
    ]);
    const live = liveSpaceTargets(stored, [{ id: first, target: liveFirst }]);
    expect(live.get(first)).toBe(liveFirst);
    expect(live.get(second)).toBe(storedSecond);
    expect(stored.get(first)).toBe(storedFirst);
  });

  it('keeps a composed entry only while its Space is referenced', () => {
    const composed = openDerivationSpace();
    const unopened = uuidSchema.parse('00000000-0000-4000-8000-000000000099');
    const referenced = referencedComposedSpaces([unopened, composed.id], [composed]);

    expect(referenced).toHaveLength(1);
    expect(referenced[0]).toBe(composed);
    expect(referencedComposedSpaces([unopened], [composed])).toEqual([]);
  });
});
