import type { GraphId, SpaceView } from '@project/core';
import { SpaceResourceSelectors, type SpaceResourceSelectorsProps } from '@project/ui';
import {
  spaceResourceContextCommands,
  type SpaceResourceRailContext,
} from './space-resource-context-commands';
import type { SpaceResourceTarget, SpaceResourceTargetMap } from './space-resource-lifecycle';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * The two lists an Open Space Resource chooses from, the commands that act on
 * them, and the rail fragment that draws both.
 *
 * Built here rather than in the decoration layer because the pairing is a
 * domain rule: the Graphs offered are the selected Map's alone, so a Resource
 * whose stored Map has since been deleted offers no Graphs rather than the
 * previous Map's (ADR 0040, ADR 0068). Context commands stay sourced from
 * {@link spaceResourceContextCommands}.
 */
export interface BuildSpaceResourceRailInput {
  readonly target: SpaceResourceTarget;
  readonly selection: SpaceView | undefined;
  readonly disabled: boolean;
  /**
   * Why the shown Map can be neither changed nor deleted now, naming the tab
   * to close first; `undefined` where both may run.
   */
  readonly mapReason?: string | undefined;
  /**
   * Whether the shown Space's own authoring, its Maps and Graphs, is offered
   * on the lists while they are enabled: under a Claim (ADR 0142). The links
   * are offered either way, since they author nothing.
   */
  readonly authorsShownSpace: boolean;
  readonly complete: (
    targetMap: Pick<SpaceResourceTargetMap, 'id'>,
    graphId: GraphId,
  ) => string | null;
  readonly onEditingChange?: (editing: boolean) => void;
  readonly onReport: (message: string | null) => void;
  readonly context: SpaceResourceRailContext | undefined;
}

export function buildSpaceResourceRail({
  target,
  selection,
  disabled,
  mapReason,
  authorsShownSpace,
  complete,
  onEditingChange,
  onReport,
  context,
}: BuildSpaceResourceRailInput) {
  const selectedMap = target.maps.find((m) => m.id === selection?.map);
  const mapOf = (id: string): SpaceResourceTargetMap | undefined =>
    target.maps.find((m) => m.id === id);
  const commands =
    context === undefined || selection === undefined
      ? undefined
      : spaceResourceContextCommands(
          context,
          selection,
          complete,
          () => authorsShownSpace && !disabled,
        );
  const optional: Mutable<
    Pick<SpaceResourceSelectorsProps, 'onEditingChange' | 'mapCommands' | 'graphCommands'>
  > = {};
  if (onEditingChange !== undefined) optional.onEditingChange = onEditingChange;
  if (commands !== undefined) {
    optional.mapCommands = commands.mapCommands;
    if (commands.graphCommands !== undefined) optional.graphCommands = commands.graphCommands;
  }
  return (
    <SpaceResourceSelectors
      onReport={onReport}
      maps={target.maps.map(({ id, title }) => ({ id, title }))}
      graphs={selectedMap?.graphs ?? []}
      mapId={selectedMap?.id ?? null}
      graphId={
        selectedMap?.graphs.some((graph) => graph.id === selection?.graph)
          ? (selection?.graph ?? null)
          : null
      }
      onMapChange={(id) => {
        const chosen = mapOf(id);
        // The Map's own Active Graph, and the head of its list only where it
        // has authored none — which is what an absent `activeGraph` means
        // (ADR 0040). Resolved against the Map's Graphs rather than trusted:
        // the seed has to be a Graph this Map owns or the aggregate refuses
        // the Resource that names it.
        if (chosen === undefined) return;
        const seed =
          chosen.graphs.find((graph) => graph.id === chosen.activeGraph) ?? chosen.graphs[0];
        // A Map owns at least one Graph, so this is the type-level boundary
        // between a validated Space and the ids read out of it, not a Map an
        // author can choose and leave half-selected.
        if (seed === undefined) return;
        complete(chosen, seed.id);
      }}
      onGraphChange={(id) => {
        if (selectedMap === undefined) return;
        const graph = selectedMap.graphs.find((candidate) => candidate.id === id);
        if (graph !== undefined) complete(selectedMap, graph.id);
      }}
      mapReason={mapReason}
      disabled={disabled}
      {...optional}
    />
  );
}
