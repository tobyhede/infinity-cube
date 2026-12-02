import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { createPendingDrag, type ResourcesDrag } from '../src/resources-drag';

const id = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const mapId = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const otherId = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const otherMapId = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const settle = () => undefined;

describe('placement drag', () => {
  const resource: ResourcesDrag = { kind: 'resource', resourceId: id, mapId, settle };
  const space: ResourcesDrag = { kind: 'space', space: { id, title: 'Space' }, mapId, settle };

  describe.each([resource, space])('a $kind drag', (row) => {
    const drop = { kind: row.kind, id, mapId };

    it('returns the matching row once', () => {
      const pending = createPendingDrag();
      pending.start(row);
      expect(pending.take(drop)).toBe(row);
      expect(pending.take(drop)).toBeNull();
    });

    it.each([
      ['another row', { ...drop, id: otherId }],
      ['another Map', { ...drop, mapId: otherMapId }],
    ] as const)('discards the drag after a drop on %s', (_case, mismatch) => {
      const pending = createPendingDrag();
      pending.start(row);
      expect(pending.take(mismatch)).toBeNull();
      expect(pending.take(drop)).toBeNull();
    });
  });

  it('returns nothing before any row starts a drag', () => {
    expect(createPendingDrag().take({ kind: 'resource', id, mapId })).toBeNull();
  });

  it('replaces a pending Resource drag when a Space row starts a drag', () => {
    const pending = createPendingDrag();
    pending.start(resource);
    pending.start(space);
    expect(pending.take({ kind: 'space', id, mapId })).toBe(space);
  });

  it('discards a cancelled drag', () => {
    const pending = createPendingDrag();
    pending.start({ kind: 'resource', resourceId: id, mapId, settle });
    pending.cancel();
    expect(pending.take({ kind: 'resource', id, mapId })).toBeNull();
  });

  it('consumes the pending row even when the first drop mismatches', () => {
    const pending = createPendingDrag();
    pending.start({ kind: 'resource', resourceId: id, mapId, settle });
    expect(pending.take({ kind: 'space', id, mapId })).toBeNull();
    expect(pending.take({ kind: 'resource', id, mapId })).toBeNull();
  });
});
