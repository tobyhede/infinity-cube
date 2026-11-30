import { spaceReferences, type Resource, type UUID } from '@project/core';
import type { OpenSpace } from './open-spaces';
import type { SpaceResourceTarget } from './space-resource-lifecycle';

/** What every Space Resource on a canvas needs from the Spaces it references. */
export type SpaceResourceTargets = ReadonlyMap<UUID, SpaceResourceTarget>;

/** No Space Resource in this Space, or none read yet — one shared empty value. */
export const NO_SPACE_RESOURCE_TARGETS: SpaceResourceTargets = new Map();

/** The distinct Spaces the Space Resources of one Space reference, in authored order. */
export const referencedSpaceIds = (resources: readonly Resource[]): readonly UUID[] => [
  ...new Set(resources.flatMap((resource) => spaceReferences(resource))),
];

/**
 * What one target's read came back with, kept apart from the others'.
 *
 * `answered` separates the two states an absent target can represent, which is the
 * whole reason the reads are settled one by one: `read` resolves `undefined`
 * for a Space that is gone or no longer passes intake — an answer *about* that
 * Space — and rejects when the transport could not get one at all.
 */
export type TargetRead =
  | { readonly id: UUID; readonly answered: true; readonly target: SpaceResourceTarget | undefined }
  | { readonly id: UUID; readonly answered: false };

/**
 * The map one batch of reads leaves behind, over the one it replaces.
 *
 * Keyed and ordered by the ids just asked for, so a Space no longer referenced
 * drops out rather than accumulating. A failed read contributes whatever that
 * target already had: it is not an answer, so it neither installs nor erases.
 */
export const nextTargets = (
  reads: readonly TargetRead[],
  previous: SpaceResourceTargets,
): SpaceResourceTargets => {
  const next = new Map<UUID, SpaceResourceTarget>();
  for (const entry of reads) {
    const target = entry.answered ? entry.target : previous.get(entry.id);
    if (target !== undefined) next.set(entry.id, target);
  }
  return next;
};

export interface TargetReadState {
  readonly requested: string | null;
  readonly generation: number;
  readonly entries: readonly OpenSpace[];
}

interface TargetReadStep {
  readonly state: TargetReadState;
  readonly ids: readonly UUID[];
}

export function targetReadStep(
  last: TargetReadState,
  ids: readonly UUID[],
  entries: readonly OpenSpace[],
): TargetReadStep {
  const removedEntry = last.entries.some((entry) => !entries.includes(entry));
  const requested = ids.join(' ');
  if (!removedEntry && requested === last.requested) {
    return { state: last.entries === entries ? last : { ...last, entries }, ids: [] };
  }
  return { state: { requested, entries, generation: last.generation + 1 }, ids };
}

export function cancelTargetRead(last: TargetReadState): TargetReadState {
  return { ...last, requested: null, generation: last.generation + 1 };
}

export function settleTargetRead(
  last: TargetReadState,
  generation: number,
  reads: readonly TargetRead[],
): TargetReadState | null {
  if (last.generation !== generation) return null;
  return reads.some(({ answered }) => !answered) ? { ...last, requested: null } : last;
}

export function visibleStoredTargets(
  ids: readonly UUID[],
  last: SpaceResourceTargets,
): SpaceResourceTargets {
  return ids.length === 0 && last.size > 0 ? NO_SPACE_RESOURCE_TARGETS : last;
}
