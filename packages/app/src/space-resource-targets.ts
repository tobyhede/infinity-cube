import { spaceReferences, spaceSelection } from '@project/core';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Resource, ResourceId, UUID } from '@project/core';
import {
  spaceResourceTarget,
  type SpaceResourceAuthoring,
  type SpaceResourceTarget,
} from './space-resource-lifecycle';
import {
  cancelTargetRead,
  nextTargets,
  NO_SPACE_RESOURCE_TARGETS,
  referencedSpaceIds,
  settleTargetRead,
  targetReadStep,
  visibleStoredTargets,
  type SpaceResourceTargets,
  type TargetRead,
  type TargetReadState,
} from './space-target-read-step';
import { useOpenSpaces } from './open-spaces-context';

export { NO_SPACE_RESOURCE_TARGETS } from './space-target-read-step';
export type { SpaceResourceTargets } from './space-target-read-step';

const NO_ENTRIES = [] as const;
const noSubscription = () => () => undefined;
const noEntries = () => NO_ENTRIES;

/**
 * The target Spaces this Space's Space Resources reference, read once each.
 *
 * Asynchronous because a target is a *different* Space: it is stored beside
 * this one rather than inside it, so nothing about the containing Space's
 * working state can say what its Maps are called (ADR 0068). The map is
 * therefore incomplete on the first render after a Space Resource appears, and every
 * surface reading it draws that Resource without its target's context until the read
 * lands — which is why a Space Resource's surface takes an absent target as a state rather
 * than as an error: it says the Space is being read in place of its chooser, which
 * `canvas-resource-decoration.test.ts` holds ('says the Space is being read in place of
 * the chooser while its target is unread').
 *
 * Reads fill the unopened targets. Open Spaces publishes changes to its live
 * entries, and their current working Spaces override those reads immediately.
 */
export const useSpaceResourceTargets = (
  resources: readonly Resource[],
  read: (spaceId: UUID) => Promise<SpaceResourceTarget | undefined>,
): SpaceResourceTargets => {
  const spaces = useOpenSpaces();
  const getEntries = useCallback(() => spaces?.getState().composed ?? NO_ENTRIES, [spaces]);
  const entries = useSyncExternalStore(
    spaces?.subscribe ?? noSubscription,
    spaces === null ? noEntries : getEntries,
  );
  const [targets, setTargets] = useState<SpaceResourceTargets>(NO_SPACE_RESOURCE_TARGETS);
  const current = useRef<TargetReadState>({ requested: null, generation: 0, entries });
  useEffect(
    () => () => {
      current.current = cancelTargetRead(current.current);
    },
    [],
  );

  const ids = useMemo(() => referencedSpaceIds(resources), [resources]);
  const next = visibleStoredTargets(ids, targets);
  if (next !== targets) setTargets(next);

  useEffect(() => {
    const step = targetReadStep(current.current, ids, entries);
    current.current = step.state;
    const { generation } = step.state;
    if (step.ids.length === 0) return;
    // Settled one target at a time rather than through one `Promise.all` that
    // rejects: each id is a read of a *different* Space, so one Space being
    // unreachable says nothing about the one the Resource beside it points at, and
    // failing the batch would hold every Space Resource on this canvas without its
    // title and selectors on account of a single bad target — on the first read
    // and again on every retry, since the bad target keeps failing.
    void Promise.all(
      step.ids.map((id): Promise<TargetRead> =>
        read(id).then(
          (target) => ({ id, answered: true, target }),
          () => ({ id, answered: false }),
        ),
      ),
    ).then((reads) => {
      const settled = settleTargetRead(current.current, generation, reads);
      if (settled === null) return;
      current.current = settled;
      setTargets((previous) => nextTargets(reads, previous));
    });
  }, [ids, read, entries]);

  return useMemo(() => {
    const live = new Map(targets);
    for (const entry of entries) {
      if (resources.some((resource) => spaceReferences(resource).includes(entry.id))) {
        live.set(entry.id, spaceResourceTarget(entry.app.currentSpace()));
      }
    }
    return live;
  }, [targets, entries, resources]);
};

/** The Title of each referenced Space, by its id. */
export const spaceTitlesById = (targets: SpaceResourceTargets): ReadonlyMap<UUID, string> =>
  new Map([...targets].map(([id, target]) => [id, target.title]));

/**
 * The Map and Graph each Space Resource selects, titled from its target,
 * keyed by the Resource.
 *
 * Two Space Resources showing one Space carry the same name wherever the Space
 * was named after them, so the selections are what tell them apart in a list. A
 * Resource whose target has not been read, or whose selection does not resolve
 * in it, is absent rather than named with a guess.
 */
export const spaceSelectionNamesById = (
  targets: SpaceResourceTargets,
  resources: readonly Resource[],
): ReadonlyMap<ResourceId, string> => {
  const names = new Map<ResourceId, string>();
  for (const resource of resources) {
    const selected = spaceSelection(resource);
    if (selected === undefined) continue;
    const targetMap = targets.get(selected.spaceId)?.maps.find(({ id }) => id === selected.map);
    const graph = targetMap?.graphs.find(({ id }) => id === selected.graph);
    if (targetMap !== undefined && graph !== undefined)
      names.set(resource.id, `${targetMap.title} · ${graph.title}`);
  }
  return names;
};

export interface SpaceResourceTargetTitles {
  readonly targets: SpaceResourceTargets;
  readonly titleById: ReadonlyMap<UUID, string>;
  readonly selectionNameById: ReadonlyMap<ResourceId, string>;
}

/**
 * The targets of one Space's Space Resources, read through its lifecycle, and
 * their Titles.
 *
 * One read per set of referenced Spaces, shared by the canvas and the Resources
 * list, so a Space Resource names the same Space wherever it is drawn.
 */
export const useSpaceResourceTargetTitles = (
  source: Pick<SpaceResourceAuthoring, 'target'>,
  resources: readonly Resource[],
): SpaceResourceTargetTitles => {
  const read = useCallback((spaceId: UUID) => source.target(spaceId), [source]);
  const targets = useSpaceResourceTargets(resources, read);
  const titleById = useMemo(() => spaceTitlesById(targets), [targets]);
  const selectionNameById = useMemo(
    () => spaceSelectionNamesById(targets, resources),
    [targets, resources],
  );
  return { targets, titleById, selectionNameById };
};
