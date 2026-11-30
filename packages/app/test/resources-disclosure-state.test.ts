import { EMPTY_ASSET_REF, uuidSchema, type Resource } from '@project/core';
import { describe, expect, it } from 'vitest';
import { resourcesDisclosureState } from '../src/resources-disclosure-state';

const resource: Resource = {
  id: uuidSchema.parse('00000000-0000-4000-8000-000000000001'),
  kind: 'markdown',
  title: 'Outside',
  content: { url: EMPTY_ASSET_REF },
};
const address = {
  mapId: uuidSchema.parse('00000000-0000-4000-8000-000000000002'),
  addressedResourceId: resource.id,
  resourcesOutsideMap: [resource],
};
const idle = { disclose: null, revealed: null };

describe('Resources disclosure state', () => {
  it('reveals a Resource once and cancels the request when the list is unavailable', () => {
    const shown = resourcesDisclosureState(idle, true, address);
    expect(shown.disclose).toEqual({ resourceId: resource.id });
    expect(resourcesDisclosureState(shown, true, { ...address })).toBe(shown);
    const withdrawn = resourcesDisclosureState(shown, false, address);
    expect(withdrawn.disclose).toBeNull();
    expect(resourcesDisclosureState(withdrawn, true, address)).toBe(withdrawn);
  });

  it('records an address even when it cannot offer a disclosure', () => {
    const withdrawn = resourcesDisclosureState(idle, false, address);
    expect(withdrawn.disclose).toBeNull();
    expect(withdrawn.revealed).toEqual({ resourceId: resource.id, mapId: address.mapId });
    expect(resourcesDisclosureState(withdrawn, true, address)).toBe(withdrawn);
  });
});
