import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { placementDrag, type ResourcesDrag } from '../src/resources-drag';

const id = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const mapId = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const otherMap = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const settle = () => undefined;

describe('placement drag', () => {
  it('consumes a matching Resource or Space drag', () => {
    const resource: ResourcesDrag = { kind: 'resource', resourceId: id, mapId, settle };
    const space: ResourcesDrag = { kind: 'space', space: { id, title: 'Space' }, mapId, settle };
    expect(placementDrag(resource, { kind: 'resource', id, mapId })).toEqual({
      remaining: null,
      drop: resource,
    });
    expect(placementDrag(space, { kind: 'space', id, mapId })).toEqual({
      remaining: null,
      drop: space,
    });
  });

  it('does not settle a stale drag or a different kind of drop', () => {
    const resource: ResourcesDrag = { kind: 'resource', resourceId: id, mapId, settle };
    expect(placementDrag(resource, { kind: 'resource', id, mapId: otherMap })).toEqual({
      remaining: null,
      drop: null,
    });
    expect(placementDrag(resource, { kind: 'space', id, mapId })).toEqual({
      remaining: null,
      drop: null,
    });
  });
});
