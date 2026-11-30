import type { ResourceId } from '@project/core';

type AddressedResourceAction =
  { readonly kind: 'clear' } | { readonly kind: 'reveal'; readonly resourceId: ResourceId };

export function addressedResourceAction(resourceId: ResourceId | null): AddressedResourceAction {
  return resourceId === null ? { kind: 'clear' } : { kind: 'reveal', resourceId };
}
