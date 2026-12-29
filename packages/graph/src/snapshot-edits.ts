import {
  titleName,
  createdMapContent,
  mapContentProblem,
  resolvedMapContent,
  resourceSize,
  sameJsonValue,
  type Graph,
  type GraphEdge,
  type JsonValue,
  type Map,
  type MapPosition,
  type ResourceBorder,
  type SpaceSnapshot,
  type ResourceDocument,
  type UUID,
} from '@project/core';
import { referencesResource, resourceReferenceProblems } from './declared-references';
import { Placement } from './placement';

/**
 * The Resource membership rules that turn a Space snapshot into the next one when
 * a Resource joins, is resized, changes Map content or border, or leaves a Map.
 *
 * `SnapshotEdit` operates on `SpaceSnapshot` — the one representation both
 * Space Authoring and the session registry already hold — rather than the
 * loaded `Space` (the registry would have to parse every snapshot to edit it)
 * or a bare `Placement` (a caller would keep assembling snapshots around it,
 * and every such assembly is a second copy of these rules free to diverge —
 * not stepping off an occupied point on a create, say).
 *
 * Every operation answers `completed(snapshot) | unchanged | refused(code)`,
 * never a throw for a domain rule (ADR 0057). This module declares its own
 * small refusal union carrying codes and typed context only — wording stays in
 * `app`, which maps a code into `AuthoringRefusal` or `SpaceResourceRefusal`.
 *
 * Operations arrive with their first real caller rather than ahead of one.
 * Both callers create and delete through `createInMap` and `deleteFromSpace`;
 * `resize`, `changeMapContent`, `changeResourceBorder`, `addToMap` and
 * `removeFromMap` are Space Authoring's alone.
 */

/** Why a `SnapshotEdit` operation refused, with the typed context a sentence needs. */
export type SnapshotEditRefusal =
  | { readonly code: 'resource-not-found' }
  | { readonly code: 'map-not-found' }
  | { readonly code: 'resource-not-in-map' }
  | { readonly code: 'resource-already-in-map' }
  /** A Resource created referencing itself. */
  | { readonly code: 'reference-targets-self'; readonly targetId: UUID }
  /** A Resource created referencing a Resource the Space does not hold. */
  | { readonly code: 'reference-target-missing'; readonly targetId: UUID }
  /** A Resource created referencing a Resource whose kind may not be a Target. */
  | { readonly code: 'reference-target-not-targetable'; readonly targetId: UUID }
  /** Map content the Resource's plugin's schema refuses. */
  | { readonly code: 'map-content-invalid' }
  | {
      readonly code: 'resource-has-references';
      /** The referencing Resources by **name**, which is what a sentence listing Resources says (ADR 0083). */
      readonly referenceTitles: readonly string[];
    };

/**
 * Where a placed Resource lands against the point it was given: `exact` keeps
 * the aimed point, and `avoidingOverlap` steps off one another Resource in the
 * Map already occupies exactly ({@link freeAnchor}).
 */
export type PlacementMode = 'exact' | 'avoidingOverlap';

/** What a `SnapshotEdit` operation answers. */
export type SnapshotEditOutcome =
  | { readonly kind: 'completed'; readonly snapshot: SpaceSnapshot }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'refused'; readonly refusal: SnapshotEditRefusal };

/**
 * How far a Resource creation steps when the point it was given is already taken,
 * and in which direction.
 *
 * Shared by Space Authoring and the session registry, because the registry has
 * to place a menu-created Space Resource exactly as a menu-created Markdown
 * Resource lands (ADR 0089), and a rule with two owners has none: a registry
 * that wrote the anchor it was given exactly would stack repeated centre-adds
 * on top of each other.
 *
 * A visible stack rather than collision avoidance: existing Resources never move,
 * and partial overlap of Resources is deliberate. Only an *exact* anchor
 * collision steps, which is what a repeated centre-add produces and a pointer
 * drop essentially never does.
 */
const STACK_STEP = 24;

const freeAnchor = (placement: Placement, anchor: MapPosition): MapPosition => {
  const taken = new Set([...placement.values()].map(({ x, y }) => `${x},${y}`));
  let at = anchor;
  // Terminates: each step is a distinct point on one diagonal, and the taken
  // set is finite, so at most one step per placed Resource can be occupied.
  for (let step = 1; taken.has(`${at.x},${at.y}`); step += 1) {
    at = { x: anchor.x + STACK_STEP * step, y: anchor.y + STACK_STEP * step };
  }
  return at;
};

/**
 * Add a new Resource to a Space, positioned in one named Map with the Map
 * content its plugin declares a new Resource stores, or none.
 *
 * The caller mints the Resource's id and document — this only places it. Refuses
 * `map-not-found` for a Map this snapshot does not name, changing
 * nothing: a coordinated create or link needs that refusal to answer a
 * containing Map gone by the time the Edit lands, rather than adding the
 * Resource to the Space with no position at all. A freshly minted id is
 * otherwise never already a member of anything, so a found Map always
 * completes.
 *
 * `avoidingOverlap` steps diagonally off a point another Resource in the named
 * Map already occupies exactly, exactly as a menu-created Markdown Resource
 * lands (ADR 0089, {@link freeAnchor}). `exact` keeps the aimed point, for a
 * caller with one to aim — create-and-connect's drop point.
 *
 * A Resource whose kind declares Resource references is refused
 * `reference-target-missing` for one the snapshot does not hold, and
 * `reference-target-not-targetable` for one whose kind may not be a Target:
 * resolution ends after one hop (ADR 0070, ADR 0113). The same rule intake enforces, asked here so an author choosing
 * the wrong Target meets a refusal rather than an unloadable Space, and the
 * creation half of the rule {@link deleteFromSpace}'s `resource-has-references`
 * enforces from the other side.
 */
function createInMap(
  snapshot: SpaceSnapshot,
  mapId: UUID,
  resourceId: UUID,
  document: ResourceDocument,
  position: MapPosition,
  mode: PlacementMode,
): SnapshotEditOutcome {
  const maps = snapshot.document.maps ?? [];
  const target = maps.find((m) => m.id === mapId);
  if (target === undefined) {
    return { kind: 'refused', refusal: { code: 'map-not-found' } };
  }
  const [problem] = resourceReferenceProblems(
    resourceId,
    document,
    (id) => snapshot.resources.find((resource) => resource.id === id)?.document.kind,
  );
  if (problem !== undefined) return refused(problem);
  const placement = Placement.fromMap(target);
  const at = mode === 'avoidingOverlap' ? freeAnchor(placement, position) : position;
  // The Map content its plugin says a new Resource stores, or none (ADR 0191):
  // core/test/plugin-kind.test.ts › "stores the Map content a plugin declares
  // for a new Resource, and none where it declares none (ADR 0191)".
  const content = createdMapContent(document.kind);
  return withPlacement(
    { ...snapshot, resources: [...snapshot.resources, { id: resourceId, document }] },
    mapId,
    Placement.place(
      placement,
      resourceId,
      content === undefined ? { x: at.x, y: at.y } : { x: at.x, y: at.y, content },
    ),
  );
}

const incidentTo = (edge: GraphEdge, resourceIds: ReadonlySet<UUID>): boolean =>
  resourceIds.has(edge.from) || resourceIds.has(edge.to);

/**
 * The Graphs without any Edges incident to the removed Resources.
 *
 * A Resource that is not a member of a Map cannot be an endpoint of a Graph
 * that Map owns (ADR 0040), so this is what both removals owe: Remove from Map
 * applies it to the one Map, and Delete from Space to every Map. The Graphs
 * themselves stay, empty ones included: deleting a Graph is its own action.
 */
const withoutIncidentEdges = (graphs: readonly Graph[], removed: ReadonlySet<UUID>): Graph[] =>
  graphs.map((graph) => ({
    ...graph,
    edges: graph.edges.filter((edge) => !incidentTo(edge, removed)),
  }));

/**
 * Remove a Resource from a Space entirely: its own entry, its position and every
 * Edge incident to it in **every** Map. No other Resource moves: removal changes
 * no size, so it displaces nobody.
 *
 * Kind-agnostic — deleting a Space Resource this way is exactly this, and the
 * cross-Space cascade that follows (deleting a target Space nothing
 * references any more) is the registry's own next step, not this operation's.
 * `defaultMap`, `activeGraph` and every title are untouched.
 *
 * Refuses `resource-not-found` for an id the Space does not hold, and
 * `resource-has-references` — naming by title every Resource in this Space
 * that still references it: a Resource whose declared reference is missing is
 * not one intake accepts (ADR 0070), so the Space must not lose one out from
 * under the Resources that reference it.
 */
function deleteFromSpace(snapshot: SpaceSnapshot, resourceId: UUID): SnapshotEditOutcome {
  if (!snapshot.resources.some((resource) => resource.id === resourceId)) {
    return { kind: 'refused', refusal: { code: 'resource-not-found' } };
  }
  const incoming = snapshot.resources.filter((resource) =>
    referencesResource(resource.document, resourceId),
  );
  if (incoming.length > 0) {
    return {
      kind: 'refused',
      refusal: {
        code: 'resource-has-references',
        referenceTitles: incoming.map((reference) => titleName(reference.document.title)),
      },
    };
  }
  const removed = new Set([resourceId]);
  const maps = snapshot.document.maps ?? [];
  return {
    kind: 'completed',
    snapshot: {
      ...snapshot,
      resources: snapshot.resources.filter((resource) => resource.id !== resourceId),
      document: {
        ...snapshot.document,
        maps: maps.map((m) => ({
          ...m,
          positions: Placement.toPositions(Placement.remove(Placement.fromMap(m), removed)),
          graphs: withoutIncidentEdges(m.graphs, removed),
        })),
      },
    },
  };
}

/** What Delete from Space reaches besides the Resource itself: the Maps and Graphs it changes. */
export interface DeletionReach {
  /** The Maps that place the Resource, in declared order: each loses its position. */
  readonly maps: readonly Map[];
  /**
   * The Graphs holding an Edge connected to the Resource, each with the Map that
   * owns it, in declared order: each loses those Edges. A Graph's name is unique
   * only within its Map, so the Map travels with it.
   */
  readonly graphs: readonly { readonly map: Map; readonly graph: Graph }[];
}

/**
 * What {@link deleteFromSpace} would change for `resourceId`, read before it
 * runs so the question that asks for it can say so. Every Map it names loses
 * the Resource's position, every Graph it names loses at least one Edge, and
 * nothing else is touched; `snapshot-edits.property.test.ts`'s
 * `deletionReach properties` holds the two together.
 */
export function deletionReach(maps: readonly Map[], resourceId: UUID): DeletionReach {
  const removed = new Set([resourceId]);
  return {
    maps: maps.filter((m) => Object.hasOwn(m.positions, resourceId)),
    graphs: maps.flatMap((m) =>
      m.graphs
        .filter((graph) => graph.edges.some((edge) => incidentTo(edge, removed)))
        .map((graph) => ({ map: m, graph })),
    ),
  };
}

/**
 * The Graphs of `removedFrom` that Remove from Map loses Edges in when it removes
 * `resourceIds` from it, in declared order: each holds an Edge connected to one
 * of them. Every Graph it names loses at least one Edge, and no other Graph of
 * any Map changes; `snapshot-edits.property.test.ts`'s `removalReach` property
 * holds this to `SnapshotEdit.removeFromMap`.
 */
export function removalReach(removedFrom: Map, resourceIds: readonly UUID[]): readonly Graph[] {
  const removed = new Set<UUID>(resourceIds);
  return removedFrom.graphs.filter((graph) =>
    graph.edges.some((edge) => incidentTo(edge, removed)),
  );
}

/** Identity of each Edge that Remove from Map would take from its Graph. */
export function removalEdgeKeys(
  removedFrom: Map,
  resourceIds: readonly UUID[],
): ReadonlySet<string> {
  const removed = new Set(resourceIds);
  return new Set(
    removedFrom.graphs.flatMap((graph) =>
      graph.edges
        .filter((edge) => incidentTo(edge, removed))
        .map((edge) => JSON.stringify([graph.id, edge.from, edge.to])),
    ),
  );
}

/** A width and a height together: a Resource's size. */
type Extent = { readonly width: number; readonly height: number };

/** The named Map, and the placement it holds, or the refusal for a Map that is gone. */
const placedIn = (
  snapshot: SpaceSnapshot,
  mapId: UUID,
): { readonly map: Map; readonly placement: Placement } | SnapshotEditRefusal => {
  const found = (snapshot.document.maps ?? []).find((candidate) => candidate.id === mapId);
  if (found === undefined) return { code: 'map-not-found' };
  return { map: found, placement: Placement.fromMap(found) };
};

/** The snapshot with one Map's positions replaced, and nothing else changed. */
const withPlacement = (
  snapshot: SpaceSnapshot,
  mapId: UUID,
  placement: Placement,
): SnapshotEditOutcome => ({
  kind: 'completed',
  snapshot: {
    ...snapshot,
    document: {
      ...snapshot.document,
      maps: (snapshot.document.maps ?? []).map((m) =>
        m.id === mapId ? { ...m, positions: Placement.toPositions(placement) } : m,
      ),
    },
  },
});

const refused = (refusal: SnapshotEditRefusal): SnapshotEditOutcome => ({
  kind: 'refused',
  refusal,
});

const UNCHANGED: SnapshotEditOutcome = { kind: 'unchanged' };

/**
 * Resize a Resource in one Map, moving the Resources clear of it by the change
 * from the size it had (ADR 0084, ADR 0093). The size is written even when it
 * is the Closed Size, and its Map content is kept. `unchanged` at the
 * size it already draws at. The floor is the schema's: no size below the
 * Closed Size reaches here from a gesture, and intake refuses one.
 */
function resize(
  snapshot: SpaceSnapshot,
  mapId: UUID,
  resourceId: UUID,
  size: Extent,
): SnapshotEditOutcome {
  const placed = placedIn(snapshot, mapId);
  if ('code' in placed) return refused(placed);
  const at = placed.placement.get(resourceId);
  if (at === undefined) return refused({ code: 'resource-not-in-map' });
  const before = resourceSize(at);
  if (before.width === size.width && before.height === size.height) return UNCHANGED;
  const resized = Placement.place(placed.placement, resourceId, {
    ...at,
    size: { width: size.width, height: size.height },
  });
  return withPlacement(snapshot, mapId, Placement.displace(resized, resourceId, before, size));
}

/**
 * Write a Resource's Map content in one Map (ADR 0142): what its plugin keeps
 * for it there, as an Ur Resource keeps its Shape (ADR 0121). The plugin's own
 * schema decides what is accepted.
 *
 * It changes no rect, so no neighbour moves and the Resource's size is kept.
 * `unchanged` for the value the plugin is already given there, so the plugin's
 * default is `unchanged` on an entry that stores none.
 */
function changeMapContent(
  snapshot: SpaceSnapshot,
  mapId: UUID,
  resourceId: UUID,
  content: JsonValue,
): SnapshotEditOutcome {
  const placed = placedIn(snapshot, mapId);
  if ('code' in placed) return refused(placed);
  const at = placed.placement.get(resourceId);
  if (at === undefined) return refused({ code: 'resource-not-in-map' });
  const resource = snapshot.resources.find((candidate) => candidate.id === resourceId);
  if (resource === undefined) return refused({ code: 'resource-not-found' });
  const kind = resource.document.kind;
  if (mapContentProblem(kind, content) !== undefined) {
    return refused({ code: 'map-content-invalid' });
  }
  if (sameJsonValue(resolvedMapContent(kind, at.content), content)) return UNCHANGED;
  return withPlacement(
    snapshot,
    mapId,
    Placement.place(placed.placement, resourceId, { ...at, content }),
  );
}

/** Author all four border settings on one Map entry without changing its geometry. */
function changeResourceBorder(
  snapshot: SpaceSnapshot,
  mapId: UUID,
  resourceId: UUID,
  border: ResourceBorder,
): SnapshotEditOutcome {
  const placed = placedIn(snapshot, mapId);
  if ('code' in placed) return refused(placed);
  const at = placed.placement.get(resourceId);
  if (at === undefined) return refused({ code: 'resource-not-in-map' });
  if (at.border !== undefined && sameJsonValue(at.border, border)) return UNCHANGED;
  return withPlacement(
    snapshot,
    mapId,
    Placement.place(placed.placement, resourceId, { ...at, border }),
  );
}

/**
 * Add a Resource the Space already holds to one Map, with no Edge.
 *
 * Membership and a position, and nothing else: a Resource added back to a Map
 * is detached, and neither the Edges nor the Shape it once had there are
 * inferred back, so its plugin is given its default Map content (ADR 0142). The position is an authored one
 * (ADR 0084); `avoidingOverlap` steps off a point another Resource already
 * occupies exactly, as a creation from a menu does ({@link freeAnchor}), and
 * `exact` keeps it.
 */
function addToMap(
  snapshot: SpaceSnapshot,
  mapId: UUID,
  resourceId: UUID,
  position: MapPosition,
  mode: PlacementMode,
): SnapshotEditOutcome {
  const placed = placedIn(snapshot, mapId);
  if ('code' in placed) return refused(placed);
  if (!snapshot.resources.some((resource) => resource.id === resourceId)) {
    return refused({ code: 'resource-not-found' });
  }
  if (placed.placement.has(resourceId)) return refused({ code: 'resource-already-in-map' });
  const at = mode === 'avoidingOverlap' ? freeAnchor(placed.placement, position) : position;
  return withPlacement(
    snapshot,
    mapId,
    Placement.place(placed.placement, resourceId, { x: at.x, y: at.y }),
  );
}

/**
 * Remove the given Resources from one Map in one Edit, including every incident Edge
 * in its Graphs. No other Resource moves.
 *
 * The Resources stay in the Space and in every other Map. References to them
 * remain valid because each Target still belongs to the Space (ADR 0070).
 */
function removeFromMap(
  snapshot: SpaceSnapshot,
  mapId: UUID,
  resourceIds: readonly UUID[],
): SnapshotEditOutcome {
  const placed = placedIn(snapshot, mapId);
  if ('code' in placed) return refused(placed);
  if (resourceIds.length === 0) return UNCHANGED;
  if (resourceIds.some((id) => !placed.placement.has(id))) {
    return refused({ code: 'resource-not-in-map' });
  }
  const removed = new Set(resourceIds);
  return {
    kind: 'completed',
    snapshot: {
      ...snapshot,
      document: {
        ...snapshot.document,
        maps: (snapshot.document.maps ?? []).map((m) =>
          m.id === mapId
            ? {
                ...m,
                positions: Placement.toPositions(Placement.remove(placed.placement, removed)),
                graphs: withoutIncidentEdges(m.graphs, removed),
              }
            : m,
        ),
      },
    },
  };
}

export const SnapshotEdit = {
  createInMap,
  deleteFromSpace,
  resize,
  changeMapContent,
  changeResourceBorder,
  addToMap,
  removeFromMap,
} as const;
