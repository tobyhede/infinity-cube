import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { completePlacementDrag, type ResourcesDrag } from '../src/resources-drag';

const id = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const mapId = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const otherMap = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const settle = () => undefined;

describe('placement drag', () => {
  it('consumes a matching Resource or Space drag', () => {
    const resource: ResourcesDrag = { kind: 'resource', resourceId: id, mapId, settle };
    const space: ResourcesDrag = { kind: 'space', space: { id, title: 'Space' }, mapId, settle };
    expect(completePlacementDrag(resource, { kind: 'resource', id, mapId })).toBe(resource);
    expect(completePlacementDrag(space, { kind: 'space', id, mapId })).toBe(space);
  });

  it('does not settle a stale drag or a different kind of drop', () => {
    const resource: ResourcesDrag = { kind: 'resource', resourceId: id, mapId, settle };
    expect(completePlacementDrag(resource, { kind: 'resource', id, mapId: otherMap })).toBeNull();
    expect(completePlacementDrag(resource, { kind: 'space', id, mapId })).toBeNull();
    expect(completePlacementDrag(resource, { kind: 'resource', id: otherMap, mapId })).toBeNull();
    expect(completePlacementDrag(null, { kind: 'resource', id, mapId })).toBeNull();
  });
});
