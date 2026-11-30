import type { UUID } from '@project/core';
import type { OpenSpace } from './open-spaces';
import type { SpaceResourceTarget } from './space-resource-lifecycle';
import type { SpaceResourceTargets } from './space-target-read-step';

export function referencedComposedSpaces(
  ids: readonly UUID[],
  entries: readonly OpenSpace[],
): readonly OpenSpace[] {
  return entries.filter(({ id }) => ids.includes(id));
}

interface LiveTarget {
  readonly id: UUID;
  readonly target: SpaceResourceTarget;
}

export function liveSpaceTargets(
  stored: SpaceResourceTargets,
  live: readonly LiveTarget[],
): SpaceResourceTargets {
  const targets = new Map(stored);
  for (const { id, target } of live) targets.set(id, target);
  return targets;
}
