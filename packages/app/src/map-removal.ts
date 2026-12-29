import type { PluginGate } from './plugin-host/plugin-gate';
import { shortTitle, type Map as SpaceMap, type ResourceId } from '@project/core';
import { graphColorsByGraphId, removalEdgeKeys, removalReach, type Space } from '@project/graph';
import type { ObserverErrorReporter } from '@project/persistence';
import { graphAppearance } from '@project/ui';
import { canvasElement } from './canvas-element';
import type { CommandOutcomes } from './command-outcomes';
import type {
  DeleteConfirmation,
  DeleteQuestion,
  DeleteQuestionWords,
  FocusFallback,
} from './delete-confirmation';
import type { SettledResult } from './space-authoring';
import type { MapSurface } from './map-surface';
import { caretToCanvasOnceUndrawn, placedOnShownMap } from './removal-caret';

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
 * **What a removal leaves behind is not this module's.** Each selection runs
 * through command outcomes' `resource-remove` channel, which owns the notice
 * (`command-outcomes.test.ts`, `publishes a refused Remove from Map under its own
 * title`).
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
  const losing = removalReach(removedFrom, resourceIds);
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
 * Remove these Resources from the Map an Occurrence shows, asking first when Edges
 * would go. `focusFallback` is where the caret goes when the question closes
 * and the control that armed it has gone; the canvas when none is named.
 */
export type RemoveFromMap = (
  resourceIds: readonly ResourceId[],
  focusFallback?: FocusFallback,
) => void;

export interface MapRemovalDependencies {
  readonly gate?: Pick<PluginGate, 'protectedBy'>;
  /** The Occurrence the removal acts on: its Map, read at asking, and where its Edit lands. */
  readonly surface: Pick<MapSurface, 'view' | 'authoring'>;
  readonly commandOutcomes: CommandOutcomes;
  readonly reportObserverError?: ObserverErrorReporter;
  /** The one question every destructive command asks through. */
  readonly deleteConfirmation: Pick<DeleteConfirmation, 'arm'>;
  /** The node id for this Resource in this Occurrence; its id on the Canvas Map. */
  readonly nodeIdOf?: (resourceId: ResourceId) => string;
}

const ownId = (resourceId: ResourceId): string => resourceId;

/**
 * The answer removes only from the Map the question named. When the Occurrence
 * shows another Map by then, as a drawn Map following its Space Resource can,
 * it removes nothing. Asked or not, once the removal completes, a caret the
 * removed nodes drop on `body` goes to the canvas (`caretToCanvasOnceUndrawn`).
 */
export const removeFromMapAsking =
  ({
    surface,
    gate,
    commandOutcomes,
    deleteConfirmation,
    nodeIdOf = ownId,
    reportObserverError = (error) => console.error('Map removal observer failed', error),
  }: MapRemovalDependencies): RemoveFromMap =>
  (resourceIds, focusFallback = canvasElement) => {
    const { selectedMap } = surface.view();
    const askedOf = selectedMap.map.id;
    const returnCaret = (): void => {
      caretToCanvasOnceUndrawn(
        canvasElement(),
        resourceIds.filter((resourceId) => !placedOnShownMap(surface, resourceId)).map(nodeIdOf),
      );
    };
    const title = gate?.protectedBy(resourceIds, askedOf);
    if (title !== undefined) {
      commandOutcomes.run(
        'resource-remove',
        () => ({ kind: 'refused', refusal: { code: 'open-source-edit', title } }),
        resourceIds.length,
      );
      return;
    }
    const attempt = (
      renewed: boolean,
    ): DeleteQuestion | undefined | Promise<DeleteQuestion | undefined> => {
      const current = surface.view();
      if (current.selectedMap.map.id !== askedOf) {
        if (renewed) returnCaret();
        return undefined;
      }
      const removedFrom = current.selectedMap.map;
      const words = mapRemovalWords(current.space, removedFrom, resourceIds);
      const confirmation = { mapId: askedOf, edgeKeys: removalEdgeKeys(removedFrom, resourceIds) };
      const completion = { kind: 'removed-resource-from-map', resourceIds, confirmation } as const;
      const run = (): DeleteQuestion | undefined | Promise<DeleteQuestion | undefined> => {
        if (surface.view().selectedMap.map.id !== askedOf) {
          returnCaret();
          return undefined;
        }
        const outcome = commandOutcomes.run(
          'resource-remove',
          () => {
            const settled = Promise.withResolvers<SettledResult>();
            const result = surface.authoring.complete(completion, settled.resolve);
            return result.kind === 'queued' ? settled.promise : result;
          },
          resourceIds.length,
        );
        const finish = (
          result: Awaited<typeof outcome>,
        ): DeleteQuestion | undefined | Promise<DeleteQuestion | undefined> => {
          if (result.kind === 'refused' && result.refusal.code === 'map-removal-edges-changed') {
            return attempt(true);
          }
          if (result.kind === 'completed' || words !== null || renewed) returnCaret();
          return undefined;
        };
        return outcome instanceof Promise ? outcome.then(finish) : finish(outcome);
      };
      if (words === null) return run();
      return {
        ...words,
        renewed,
        description: renewed
          ? `The Edges affected by this removal changed. ${words.description}`
          : words.description,
        run: async () => {
          const next = await run();
          return next === undefined ? undefined : { kind: 'renew', question: next };
        },
        focusFallback,
      };
    };
    const arm = (question: DeleteQuestion | undefined): void => {
      if (question !== undefined) deleteConfirmation.arm(question);
    };
    const question = attempt(false);
    // A command without a question returns immediately even if its Edit was queued.
    if (question instanceof Promise) void question.then(arm).catch(reportObserverError);
    else arm(question);
  };

export type MapRemoval = ReturnType<typeof bindMapRemoval>;

/** Resolve the targets from this drawing each time a command reads them. */
export function removalTargets(surface: MapSurface, resourceId?: ResourceId): ResourceId[] {
  const nodes = surface.adapter.getState().projection?.nodes ?? [];
  const selected = nodes.filter((node) => node.selected).map((node) => node.data.resourceId);
  if (resourceId === undefined) return selected;
  return selected.includes(resourceId)
    ? [resourceId, ...selected.filter((id) => id !== resourceId)]
    : [resourceId];
}

/**
 * Remove from Map bound to one Occurrence, its targets read when it is called.
 *
 * With no id it removes the selection, and nothing when none is selected. A
 * selected id leads the whole selection; an unselected id goes alone
 * (`map-removal.test.tsx`, `reads %s selection at invocation and keeps it
 * through confirmation`). It asks first when Edges would go, and reports a
 * refusal through command outcomes.
 */
export function bindMapRemoval(dependencies: MapRemovalDependencies & { surface: MapSurface }) {
  const remove = removeFromMapAsking(dependencies);
  return (resourceId?: ResourceId, focusFallback?: FocusFallback) => {
    const targets = removalTargets(dependencies.surface, resourceId);
    if (targets.length > 0) remove(targets, focusFallback);
  };
}
