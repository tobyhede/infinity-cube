import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { dockCommandAvailability } from '../src/dock-command-availability';

const spaceId = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const metaSpaceId = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const availability = { chromeTitleEdit: true, deleteResource: true, leaveMap: true, present: true };
const facts = {
  availability,
  spaceId,
  metaSpaceId,
  exiting: null,
  presenting: false,
  hasEdges: true,
};
const rename = () => null;
const remove = () => undefined;

describe('Dock command availability', () => {
  it('exposes available commands and withholds rename and delete when asked', () => {
    expect(dockCommandAvailability(facts, rename, remove)).toEqual({
      rename,
      deleteResource: remove,
      exitDisabled: false,
      presentDisabled: false,
    });
    expect(
      dockCommandAvailability(
        {
          ...facts,
          availability: { ...availability, chromeTitleEdit: false, deleteResource: false },
        },
        rename,
        remove,
      ),
    ).toMatchObject({ rename: null, deleteResource: undefined });
  });

  it('withholds Exit for the Meta Space, no session, or an in-flight Exit', () => {
    for (const partial of [{ metaSpaceId: spaceId }, { metaSpaceId: null }, { exiting: spaceId }]) {
      expect(dockCommandAvailability({ ...facts, ...partial }, rename, remove).exitDisabled).toBe(
        true,
      );
    }
  });

  it('withholds starting presentation for an empty Graph without disabling a live presentation', () => {
    expect(
      dockCommandAvailability({ ...facts, hasEdges: false }, rename, remove).presentDisabled,
    ).toBe(true);
    expect(
      dockCommandAvailability({ ...facts, hasEdges: false, presenting: true }, rename, remove)
        .presentDisabled,
    ).toBe(false);
  });
});
