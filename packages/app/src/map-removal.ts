import { shortTitle, type Map as SpaceMap, type ResourceId } from '@project/core';
import { graphColorsByGraphId, type Space } from '@project/graph';
import { graphAppearance } from '@project/ui';
import { canvasElement } from './canvas-element';
import type { CommandOutcomes } from './command-outcomes';
import type { DeleteConfirmation, DeleteQuestionWords, FocusFallback } from './delete-confirmation';
import type { MapSurface } from './map-surface';

/**
 * Remove from Map: asks first only when it would delete Edges (UI-85, ADR 0153).
 *
 * A removal keeps each Resource in the Space but discards everything the Map
 * held for it. Its position, size and Map content are one gesture to set again,
 * so they are no reason to ask; an Edge in one of the Map's Graphs is authored
 * work a re-add does not bring back, so when any would go the delete
 * confirmation asks first, naming each Resource, the Map and each Graph that
 * loses Edges. Otherwise it removes at once.
 *
 * **What a removal leaves behind is not this module's.** Each removal runs
 * through command outcomes' `resource-remove` channel, which owns the notice.
 */

/** “A”, “A” and “B”, or “A”, “B” and “C”. */
const quotedList = (names: readonly string[]): string => {
  const quoted = names.map((name) => `“${name}”`);
  const last = quoted.pop();
  return quoted.length === 0 ? (last ?? '') : `${quoted.join(', ')} and ${last ?? ''}`;
};

/**
 * What Remove from Map asks before removing `resourceIds` from `removedFrom`, or `null`
 * when no Edge of the Map's Graphs touches any of them and it asks nothing.
 * The Graphs are listed in the Map's order, each in its colour and head shape.
 * A Resource the Space no longer holds is neither named nor counted.
 */
export const mapRemovalWords = (
  space: Space,
  removedFrom: SpaceMap,
  resourceIds: readonly ResourceId[],
): DeleteQuestionWords | null => {
  const removed = new Set<string>(resourceIds);
  const losing = removedFrom.graphs.filter((graph) =>
    graph.edges.some((edge) => removed.has(edge.from) || removed.has(edge.to)),
  );
  if (losing.length === 0) return null;
  const names = resourceIds.flatMap((resourceId) => {
    const resource = space.lookup.resource(resourceId);
    return resource === undefined ? [] : [shortTitle(resource.title)];
  });
  const colorByGraphId = graphColorsByGraphId(space);
  const mapTitle = shortTitle(removedFrom.title);
  const one = names.length === 1;
  return {
    subject: one
      ? { kind: 'removal', name: names[0] ?? '' }
      : { kind: 'removals', name: `${names.length} Resources` },
    from: { map: mapTitle },
    description: one
      ? `Removes ${quotedList(names)} from this Map and deletes its Edges in each Graph listed. It stays in the Space.`
      : `Removes ${quotedList(names)} from this Map and deletes their Edges in each Graph listed. They stay in the Space.`,
    reach: [
      {
        key: removedFrom.id,
        title: mapTitle,
        graphs: losing.map((graph) => ({
          key: graph.id,
          title: shortTitle(graph.title),
          appearance: graphAppearance(graph, colorByGraphId),
        })),
      },
    ],
  };
};

/**
 * Remove these Resources from the Map a drawing shows, asking first when Edges
 * would go. `focusFallback` is where the caret goes when the question closes
 * and the control that armed it has gone; the canvas when none is named.
 */
export type RemoveFromMap = (
  resourceIds: readonly ResourceId[],
  focusFallback?: FocusFallback,
) => void;

export interface MapRemovalDependencies {
  /** The drawing the removal acts on: its Map, read at asking, and where its Edits land. */
  readonly surface: Pick<MapSurface, 'view' | 'authoring'>;
  readonly commandOutcomes: CommandOutcomes;
  /** The one question every destructive command asks through. */
  readonly deleteConfirmation: Pick<DeleteConfirmation, 'arm'>;
}

export const removeFromMapAsking =
  ({ surface, commandOutcomes, deleteConfirmation }: MapRemovalDependencies): RemoveFromMap =>
  (resourceIds, focusFallback = canvasElement) => {
    const remove = (): void => {
      for (const resourceId of resourceIds)
        commandOutcomes.run('resource-remove', () =>
          surface.authoring.complete({ kind: 'removed-resource-from-map', resourceId }),
        );
    };
    const { space, selectedMap } = surface.view();
    const words = mapRemovalWords(space, selectedMap.map, resourceIds);
    if (words === null) {
      remove();
      return;
    }
    deleteConfirmation.arm({ ...words, run: remove, focusFallback });
  };
