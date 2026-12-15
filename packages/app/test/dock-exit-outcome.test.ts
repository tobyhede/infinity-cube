import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { dockExitOutcome } from '../src/dock-exit-outcome';
import type { ExitSpaceResult } from '../src/open-spaces';

const spaceId = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const warning: ExitSpaceResult = { kind: 'warning', warnings: ['persistence-rejected'] };
const refusal: ExitSpaceResult = { kind: 'refused', refusal: { code: 'meta-space-permanent' } };

describe('Dock Exit outcome', () => {
  it('keeps the Space identity with warnings and refusals', () => {
    expect(dockExitOutcome(null, warning, spaceId, 'Space A')).toEqual({
      spaceId,
      title: 'Space A',
      outcome: warning,
    });
    expect(dockExitOutcome(null, refusal, spaceId, 'Space A')).toEqual({
      spaceId,
      title: 'Space A',
      outcome: refusal,
    });
  });

  it('keeps previous state for an exit that needs no Dock report', () => {
    const last = dockExitOutcome(null, warning, spaceId, 'Space A');
    expect(dockExitOutcome(last, { kind: 'discarded' }, spaceId, 'Space A')).toBe(last);
    expect(dockExitOutcome(last, { kind: 'exited' }, spaceId, 'Space A')).toBe(last);
  });
});
