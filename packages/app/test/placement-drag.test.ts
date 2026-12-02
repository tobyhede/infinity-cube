import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { createPendingDrag, type ResourcesDrag } from '../src/resources-drag';

const id = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const mapId = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const settle = () => undefined;

describe('placement drag', () => {
  it('consumes a matching Resource or Space drag', () => {
    const resource: ResourcesDrag = { kind: 'resource', resourceId: id, mapId, settle };
    const space: ResourcesDrag = { kind: 'space', space: { id, title: 'Space' }, mapId, settle };
    const pending = createPendingDrag();
    pending.start(resource);
    pending.start(space);
    expect(pending.take({ kind: 'space', id, mapId })).toBe(space);
    expect(pending.take({ kind: 'space', id, mapId })).toBeNull();
    pending.start(resource);
    expect(pending.take({ kind: 'resource', id, mapId })).toBe(resource);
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
