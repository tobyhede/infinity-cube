import type { Resource } from '@project/core';

interface RailCreation {
  readonly kind: string;
  readonly label: string;
  readonly accepts?: ((resource: Resource) => boolean) | undefined;
}

type RailOffer = Pick<RailCreation, 'kind' | 'label'>;

export function railOfferings(
  resource: Resource,
  addResource: boolean,
  creations: readonly RailCreation[],
): readonly RailOffer[] | null {
  if (!addResource) return null;
  return creations
    .filter(({ accepts }) => accepts?.(resource) !== false)
    .map(({ kind, label }) => ({ kind, label }));
}
