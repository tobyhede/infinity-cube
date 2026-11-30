import type { ResourceId } from '@project/core';

interface PlacedResource {
  readonly id: ResourceId;
}

interface EmbeddedConnection {
  readonly from: PlacedResource;
}

export function embeddedConnectionState<T extends EmbeddedConnection>(
  last: T | null,
  allowed: boolean,
  placed: readonly PlacedResource[],
): T | null {
  return last !== null && allowed && placed.some((resource) => resource.id === last.from.id)
    ? last
    : null;
}
