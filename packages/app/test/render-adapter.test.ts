import { afterEach, describe, expect, it, vi } from 'vitest';
import { Position, type Edge } from '@xyflow/react';

import { uuidSchema, type MapId, type SpaceSnapshot, type UUID } from '@project/core';
import { graphRenderEdgeId, Placement } from '@project/graph';
import { MemorySpaceBackend, openSpaceSession } from '@project/persistence';
import { ROUTED_EDGE_TYPE } from '@project/react-flow-adapter';
import { mintingIds } from './minting';
import { composeApp } from '../src/compose-app';
import { createRenderAdapter, type RenderAdapter } from '../src/render-adapter';
import { EditorDrawing } from '../src/editor-drawing';
import { createConnectionCompletion } from '../src/connection-completion';
import { embeddedNodeId } from '../src/embedded-map';
import type {
  AuthoringResult,
  EdgeEligibility,
  EdgeProposal,
  SurfaceAuthoring,
  Settle,
} from '../src/space-authoring';

import { completeDrag, moving, node, settled } from './render-adapter-fixtures';
import { textAsset } from './markdown-texts';

function editorPlacement(
  authored: Placement,
  editors: EditorDrawing['editors'],
  visibleCanvas?: EditorDrawing['visibleCanvas'],
): Placement {
  return EditorDrawing.empty.configure(editors, visibleCanvas, () => authored).draw(authored);
}

const RESOURCE_A = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const RESOURCE_B = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const RESOURCE_C = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000021');
const CREATED_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000006');

const PROJECTED = [node(RESOURCE_A, 10, 20), node(RESOURCE_B, 300, 20)];

/**
 * One projected Graph Edge, in the shape `projectGraphEdges` builds: the id
 * comes from the minter production uses, so it is the Graph and the Edge's two
 * endpoints — the same triple the Edge subject is compared by — and
 * `data.graphId` is what the adapter reads to recover the domain Edge behind
 * it.
 */
const EDGE: Edge = {
  id: graphRenderEdgeId(GRAPH_ID, { from: RESOURCE_A, to: RESOURCE_B }),
  type: ROUTED_EDGE_TYPE,
  source: RESOURCE_A,
  target: RESOURCE_B,
  data: { graphId: GRAPH_ID },
};

/** What Authoring answers about an Edge gesture before the coordinator attempts it. */
interface AuthoringCapabilities {
  /** The proposal kind this Authoring refuses; every other kind is eligible. */
  readonly refusing?: EdgeProposal['kind'];
  readonly mapPlacement?: Placement;
}

/** A Space Authoring that records what it was told, without a session behind it. */
function authoringSpy({ refusing, mapPlacement = Placement.empty() }: AuthoringCapabilities = {}) {
  const completions: unknown[] = [];
  const authoring: SurfaceAuthoring = {
    // SAFETY: `getState` is never read by these tests — the spy only needs to
    // satisfy `SurfaceAuthoring`'s shape, not implement a real state.
    getState: () => ({}) as never,
    mapPlacement: () => mapPlacement,
    subscribe: () => () => undefined,
    edgeEligibility: (proposal: EdgeProposal): EdgeEligibility =>
      proposal.kind === refusing
        ? { kind: 'refused', refusal: { code: 'edge-resource-outside-map' } }
        : { kind: 'eligible' },
    complete: (completion): AuthoringResult => {
      completions.push(completion);
      return { kind: 'completed' };
    },
  };
  return { authoring, completions };
}

function adapter(): RenderAdapter {
  return createRenderAdapter(authoringSpy().authoring);
}

/**
 * The connection completion coordinator over one adapter and one Authoring.
 *
 * Tested here rather than beside Edge Authoring because what it owns is an
 * *ordering* between those two — complete first, reconcile only on a real Edit
 * — and neither pointers nor keys appear in it.
 */
function connections(
  store: RenderAdapter,
  authoring: SurfaceAuthoring,
  reportInvariant: (error: unknown) => void = () => undefined,
) {
  return createConnectionCompletion({ adapter: store, authoring, reportInvariant });
}

/**
 * A real Session, Navigation and Authoring behind one render adapter. The spy
 * above answers what the adapter was *told*; this answers what a Space ends up
 * holding, so the two are not interchangeable.
 *
 * Opens on the selected Map's own map — Authoring derives it
 * fresh rather than holding a copy, so there is no separate starting geometry
 * to state.
 */
function sessionBackedAdapter(
  snapshot: SpaceSnapshot,
  mapId: MapId,
  /** A newer stored state, so the first commit conflicts rather than settling. */
  stored?: SpaceSnapshot,
  /** The ids this Space's Edits mint, supplied rather than mocked. */
  newId?: () => UUID,
) {
  const loaded = { snapshot, revision: 0n, exportedRevision: null };
  const backend = MemorySpaceBackend.asMeta(
    stored === undefined ? loaded : { snapshot: stored, revision: 1n, exportedRevision: null },
  );
  const session = openSpaceSession(backend, loaded);
  const { authoring, surface } = composeApp({
    spaceSession: session,
    selection: mapId,
    newId,
  });
  return { session, space: authoring, authoring: surface.authoring, store: surface.adapter };
}

/**
 * A Space whose Map places Resources A and B, leaving C outside the Map.
 *
 * The Map's position keys are its Resource membership and every Edge of a Graph
 * it owns is closed over them (ADR 0040), so the omitted Resource is one the Graph
 * never names — C, which the positioned projection does not draw.
 */
function sparsePositionedAdapter(newId?: () => UUID) {
  const snapshot: SpaceSnapshot = {
    id: SPACE_ID,
    document: {
      version: 1,
      title: 'Space',
      maps: [
        {
          id: MAP_ID,
          title: 'Map 1',
          kind: 'positioned',
          positions: {
            [uuidSchema.parse(RESOURCE_A)]: { x: 10, y: 20 },
            [uuidSchema.parse(RESOURCE_B)]: { x: 300, y: 20 },
          },
          graphs: [
            {
              id: GRAPH_ID,
              title: 'Main',
              edges: [{ from: uuidSchema.parse(RESOURCE_A), to: uuidSchema.parse(RESOURCE_B) }],
            },
          ],
        },
      ],
      defaultMap: MAP_ID,
    },
    resources: [
      {
        id: uuidSchema.parse(RESOURCE_A),
        document: { title: 'A', kind: 'markdown', content: { url: textAsset('A') } },
      },
      {
        id: uuidSchema.parse(RESOURCE_B),
        document: { title: 'B', kind: 'markdown', content: { url: textAsset('B') } },
      },
      {
        id: uuidSchema.parse(RESOURCE_C),
        document: { title: 'C', kind: 'markdown', content: { url: textAsset('C') } },
      },
    ],
  };
  return sessionBackedAdapter(snapshot, MAP_ID, undefined, newId);
}

/** The same Space, with a newer one already stored — so an Edit conflicts. */
function storedSpaceAdapter() {
  const snapshot: SpaceSnapshot = {
    id: SPACE_ID,
    document: {
      version: 1,
      title: 'Space',
      maps: [
        {
          id: MAP_ID,
          title: 'Map 1',
          kind: 'positioned',
          positions: {
            [uuidSchema.parse(RESOURCE_A)]: { x: 10, y: 20 },
            [uuidSchema.parse(RESOURCE_B)]: { x: 300, y: 20 },
          },
          graphs: [
            {
              id: GRAPH_ID,
              title: 'Main',
              edges: [{ from: uuidSchema.parse(RESOURCE_A), to: uuidSchema.parse(RESOURCE_B) }],
            },
          ],
        },
      ],
      defaultMap: MAP_ID,
    },
    resources: [
      {
        id: uuidSchema.parse(RESOURCE_A),
        document: { title: 'A', kind: 'markdown', content: { url: textAsset('A') } },
      },
      {
        id: uuidSchema.parse(RESOURCE_B),
        document: { title: 'B', kind: 'markdown', content: { url: textAsset('B') } },
      },
    ],
  };
  const stored: SpaceSnapshot = {
    ...snapshot,
    document: { ...snapshot.document, title: 'Stored' },
  };
  return sessionBackedAdapter(snapshot, MAP_ID, stored);
}

describe('render adapter', () => {
  afterEach(() => vi.restoreAllMocks());

  /*
   * Nodes and their Graph Edges are one published value, not two fields that
   * happen to be written together. The tests below pin the states that
   * separation allowed: Edges surviving without the nodes declaring their
   * handles, and Edges being dropped by a change that concerns only nodes.
   */
  it('has published no projection at all before the first placement resolves', () => {
    expect(adapter().getState().projection).toBeNull();
  });

  it('drops the published Graph Edges with their nodes when the Map changes', () => {
    const store = adapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);
    expect(store.getState().projection?.edges).toEqual([EDGE]);

    store.getState().selectMap();

    expect(store.getState().projection).toBeNull();
  });

  it('keeps the published Graph Edges through a change that concerns only nodes', () => {
    const store = adapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);

    completeDrag(store, RESOURCE_A, 500, 400);
    store.getState().selectResource(uuidSchema.parse(RESOURCE_A));

    expect(store.getState().projection?.edges).toEqual([EDGE]);
    expect(store.getState().projection?.nodes[0]?.position).toEqual({ x: 500, y: 400 });
  });

  it("takes React Flow's own selection change as the Resource selected for authoring", () => {
    // The other path into the selection: `selectResource` is the explicit store
    // action, this is React Flow reporting an ordinary click. Both read a node
    // id as a Resource identity, and only the first was covered.
    const store = adapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);

    store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: true }]);
    expect(store.getState().selection).toEqual({ kind: 'resource', resourceId: RESOURCE_A });

    store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: false }]);
    expect(store.getState().selection).toEqual({ kind: 'none' });
  });

  /*
   * A modifier click or a selection box adds to React Flow's selection without
   * deselecting what it held: the latest Resource is the subject, and the rest
   * stay selected beside it so a drag moves them all.
   */
  describe('Resources selected together', () => {
    const selectedIds = (store: RenderAdapter) =>
      store
        .getState()
        .projection?.nodes.filter((each) => each.selected === true)
        .map((each) => each.id);

    it('keeps the Resources React Flow holds selected, with the latest as the subject', () => {
      const store = adapter();
      store.getState().syncProjection(PROJECTED, [EDGE]);

      store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: true }]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_B, selected: true }]);

      expect(store.getState().selection).toEqual({ kind: 'resource', resourceId: RESOURCE_B });
      expect(selectedIds(store)).toEqual([RESOURCE_A, RESOURCE_B]);
    });

    it('makes another of them the subject when the subject is taken off the selection', () => {
      const store = adapter();
      store.getState().syncProjection(PROJECTED, [EDGE]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: true }]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_B, selected: true }]);

      store.getState().changeNodes([{ type: 'select', id: RESOURCE_B, selected: false }]);

      expect(store.getState().selection).toEqual({ kind: 'resource', resourceId: RESOURCE_A });
      expect(selectedIds(store)).toEqual([RESOURCE_A]);
    });

    it('keeps them selected through a reprojection', () => {
      const store = adapter();
      store.getState().syncProjection(PROJECTED, [EDGE]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: true }]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_B, selected: true }]);

      store.getState().syncProjection(PROJECTED, [EDGE]);

      expect(selectedIds(store)).toEqual([RESOURCE_A, RESOURCE_B]);
    });

    it('drops them all when an Edge or a Resource is selected from outside React Flow', () => {
      const store = adapter();
      store.getState().syncProjection(PROJECTED, [EDGE]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: true }]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_B, selected: true }]);

      store.getState().selectResource(RESOURCE_A);
      expect(selectedIds(store)).toEqual([RESOURCE_A]);

      store.getState().changeNodes([{ type: 'select', id: RESOURCE_B, selected: true }]);
      store.getState().changeEdges([{ type: 'select', id: EDGE.id, selected: true }]);
      expect(selectedIds(store)).toEqual([]);
    });
  });

  /*
   * **One React Flow selection action produces two callback batches.** It selects
   * the new subject and then deselects the other kind, and the second batch names
   * a subject the union has already moved past. Reading the last change would
   * answer `none` for a click that plainly selected something — which is why the
   * union is folded additively rather than derived from the resulting arrays.
   */
  describe("React Flow's select-then-cross-kind-deselect order", () => {
    const selectingEdge = (store: RenderAdapter) =>
      store.getState().changeEdges([{ type: 'select', id: EDGE.id, selected: true }]);

    it('keeps a newly selected Edge when the Resource deselection arrives after it', () => {
      const store = adapter();
      store.getState().syncProjection(PROJECTED, [EDGE]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: true }]);

      selectingEdge(store);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: false }]);

      expect(store.getState().selection).toEqual({
        kind: 'edge',
        graphId: GRAPH_ID,
        edge: { from: RESOURCE_A, to: RESOURCE_B },
      });
    });

    it('keeps a newly selected Resource when the Edge deselection arrives after it', () => {
      const store = adapter();
      store.getState().syncProjection(PROJECTED, [EDGE]);
      selectingEdge(store);

      store.getState().changeNodes([{ type: 'select', id: RESOURCE_B, selected: true }]);
      store.getState().changeEdges([{ type: 'select', id: EDGE.id, selected: false }]);

      expect(store.getState().selection).toEqual({ kind: 'resource', resourceId: RESOURCE_B });
    });

    it('clears the Resource React Flow still holds selected when an Edge takes the selection', () => {
      // The controlled node array is what React Flow's Delete key reads, so a
      // Resource left `selected` there would be deleted alongside the Edge the
      // author actually named.
      const store = adapter();
      store.getState().syncProjection(PROJECTED, [EDGE]);
      store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: true }]);

      selectingEdge(store);

      expect(store.getState().projection?.nodes.every((node) => node.selected !== true)).toBe(true);
    });
  });

  /*
   * The focus-to-selection bridge React Flow does not supply: focusing an Edge
   * selects nothing there, so Tab-to-Edge then Delete would act on whatever was
   * selected before.
   */
  it('installs a focused Edge as the selected subject', () => {
    const store = adapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);

    store.getState().selectEdge({ graphId: GRAPH_ID, edge: { from: RESOURCE_A, to: RESOURCE_B } });

    expect(store.getState().selection).toEqual({
      kind: 'edge',
      graphId: GRAPH_ID,
      edge: { from: RESOURCE_A, to: RESOURCE_B },
    });
  });

  /*
   * The selection names the domain Edge, not React Flow's id for it. A
   * deselection reported for an id this projection no longer draws names no
   * subject at all, and must not clear a selection the author has since made —
   * which is reachable whenever the previous projection held an Edge this one
   * does not, as a removed Edge is.
   */
  it('ignores a selection change for an Edge this projection does not draw', () => {
    const store = adapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);
    store.getState().selectResource(uuidSchema.parse(RESOURCE_A));

    store.getState().changeEdges([
      {
        type: 'select',
        id: graphRenderEdgeId(GRAPH_ID, { from: RESOURCE_A, to: RESOURCE_C }),
        selected: false,
      },
    ]);

    expect(store.getState().selection).toEqual({ kind: 'resource', resourceId: RESOURCE_A });
  });

  /**
   * A Resource selected before the projection draws it is selected in React Flow's
   * own node array once it does.
   *
   * Authoring selects a Resource in the same tick it creates it, one render before
   * the projection that first draws it — so `selectResource` records the subject
   * while no live node carries `selected`, and `selecting` maps over nodes that
   * do not include it yet. A projection carries no selection of its own either:
   * `projectResourceNodes` sets `data.selectedForAuthoring` and never the node's
   * `selected`. So unless the sync folds the union back in, the Resource arrives
   * unselected and stays that way — it *reads* as selected, since
   * `selectedForAuthoring` is right, while React Flow holds no selected node at
   * all. `F2` asks React Flow, so `F2` is what stops working, until any click
   * repairs it. Add Resource, Add Reference Resource and create-and-connect all land here.
   *
   * The `dimensions` change is the window in front of it: React Flow measures
   * anything it renders, so `changeNodes` is reached before that projection
   * lands. Under the additive union that cannot erase the subject — a
   * `dimensions` change is not a `select` change and `selectChanges` drops it —
   * and this pins that too: re-deriving the selection from the live node array
   * would erase it.
   */
  it('keeps a selection seeded for a Resource the projection has not drawn yet', () => {
    const store = adapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);

    store.getState().selectResource(CREATED_RESOURCE_ID);
    store
      .getState()
      .changeNodes([
        { type: 'dimensions', id: RESOURCE_A, dimensions: { width: 260, height: 146 } },
      ]);

    expect(store.getState().selection).toEqual({
      kind: 'resource',
      resourceId: CREATED_RESOURCE_ID,
    });

    store.getState().syncProjection([...PROJECTED, node(CREATED_RESOURCE_ID, 900, 20)], [EDGE]);

    const seeded = store
      .getState()
      .projection?.nodes.find((each) => each.id === CREATED_RESOURCE_ID);
    expect(seeded?.selected).toBe(true);
  });

  /**
   * The same seeding on the other path a created Resource arrives by.
   *
   * A completed create-and-connect publishes, Authoring selects the Resource it has
   * just minted, and the projection carrying that Resource reaches the store through
   * `mergeProjected` rather than `syncProjection`. Two call sites, one rule —
   * and this is the one the Edge Authoring seam uses.
   */
  it('seeds a selection for a Resource that arrives through a merged projection', () => {
    const store = adapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);

    store.getState().selectResource(CREATED_RESOURCE_ID);
    store.getState().mergeProjected([...PROJECTED, node(CREATED_RESOURCE_ID, 900, 20)]);

    const seeded = store
      .getState()
      .projection?.nodes.find((each) => each.id === CREATED_RESOURCE_ID);
    expect(seeded?.selected).toBe(true);
  });

  it('publishes a new Graph Edge only with both endpoint handle declarations', () => {
    const store = adapter();
    store.getState().syncProjection(PROJECTED, []);
    const graphId = '00000000-0000-4000-8000-000000000004';
    const sourceHandle = `${graphId}::out`;
    const targetHandle = `${graphId}::in`;
    const edge: Edge = {
      id: `${graphId}:A->B`,
      source: RESOURCE_A,
      target: RESOURCE_B,
      sourceHandle,
      targetHandle,
    };
    const nextNodes = PROJECTED.map((projected, index) => ({
      ...projected,
      handles: [
        {
          id: index === 0 ? sourceHandle : targetHandle,
          type: index === 0 ? ('source' as const) : ('target' as const),
          position: index === 0 ? Position.Right : Position.Left,
          x: index === 0 ? 300 : 0,
          y: 100,
          width: 8,
          height: 8,
        },
      ],
    }));
    const observed: ReturnType<typeof store.getState>[] = [];
    const unsubscribe = store.subscribe((state) => observed.push(state));

    store.getState().syncProjection(nextNodes, [edge]);
    unsubscribe();

    expect(observed).toHaveLength(1);
    expect(observed[0]?.projection?.edges).toEqual([edge]);
    expect(observed[0]?.projection?.nodes[0]?.handles?.map((handle) => handle.id)).toContain(
      sourceHandle,
    );
    expect(observed[0]?.projection?.nodes[1]?.handles?.map((handle) => handle.id)).toContain(
      targetHandle,
    );
  });

  it('keeps the Resources on screen when a connection completes with no fresh projection', () => {
    // A Space change starts a replacement placement, so the render path has no
    // projection to hand over — while the canvas deliberately keeps drawing the
    // Resources already on screen, which is what makes it still connectable. Nothing
    // fresh to merge means keep what is live: reconciling against an empty list
    // would blank the canvas until the strategy resolved.
    const spy = authoringSpy();
    const store = createRenderAdapter(spy.authoring);

    store.getState().syncProjection(PROJECTED, []);
    expect(
      connections(store, spy.authoring).connect(
        uuidSchema.parse(RESOURCE_A),
        uuidSchema.parse(RESOURCE_B),
        null,
      ),
    ).toEqual({ kind: 'completed', resourceId: RESOURCE_B });

    expect(store.getState().projection?.nodes.map((node) => node.id)).toEqual([
      RESOURCE_A,
      RESOURCE_B,
    ]);
  });

  /*
   * A reprojection can land while a Resource is in flight — an activated Graph or a
   * selection redraws the graph without the gesture ending. The nodes it reports
   * carry the live position, and the author has settled on nothing, so that
   * geometry is not theirs to author. Reported at review as reaching the Map
   * through a later connection; it does not, because every completion re-reports
   * first. What it does reach is the in-memory placement, which re-runs the
   * strategy under a gesture still in progress.
   */
  it('keeps the authored position when a reprojection lands mid-drag', () => {
    const { authoring, store } = sparsePositionedAdapter();
    store.getState().syncProjection(PROJECTED, []);

    store.getState().changeNodes(moving(RESOURCE_A, 90, 90));
    store.getState().syncProjection(PROJECTED, []);
    // The gesture ends where it began, so no Edit completes and nothing reports.
    store.getState().changeNodes(settled(RESOURCE_A, 10, 20));

    expect(authoring.mapPlacement()).toEqual(
      Placement.fromEntries([
        [RESOURCE_A, { x: 10, y: 20 }],
        [RESOURCE_B, { x: 300, y: 20 }],
      ]),
    );
  });

  it('keeps a neighbour at its drop across the editor boundary until the next edit', () => {
    const { authoring, store } = sparsePositionedAdapter();
    const resize = store.getState().resourceResize;
    const editors = new Map([[RESOURCE_A, { suggestedSize: { width: 640, height: 360 } }]]);
    resize.drawEditors(editors);
    resize.beginResize(RESOURCE_B);
    const drawn = store.getState().resizeDraft?.placement.get(RESOURCE_B);
    if (!drawn) throw new Error('The resize must start on the drawn neighbour');
    resize.finishResize(RESOURCE_B);
    store
      .getState()
      .syncProjection([node(RESOURCE_A, 10, 20), node(RESOURCE_B, drawn.x, drawn.y)], []);
    completeDrag(store, RESOURCE_B, 350, 20);
    expect(authoring.mapPlacement().get(RESOURCE_B)).toMatchObject({ x: 350, y: 20 });
    resize.beginResize(RESOURCE_B);
    expect(store.getState().resizeDraft?.placement.get(RESOURCE_B)).toMatchObject({
      x: 350,
      y: 20,
    });
    resize.finishResize(RESOURCE_B);
    resize.drawEditors(new Map());
    expect(authoring.mapPlacement().get(RESOURCE_B)).toMatchObject({ x: 350, y: 20 });
    resize.drawEditors(editors);
    resize.beginResize(RESOURCE_B);
    expect(store.getState().resizeDraft?.placement.get(RESOURCE_B)?.x).toBeGreaterThan(350);
  });

  it('keeps an untouched neighbour displaced after a drag returns to its start', () => {
    const { authoring, store } = sparsePositionedAdapter();
    const resize = store.getState().resourceResize;
    resize.drawEditors(new Map([[RESOURCE_A, { suggestedSize: { width: 640, height: 360 } }]]));
    resize.beginResize(RESOURCE_B);
    const drawn = store.getState().resizeDraft?.placement.get(RESOURCE_B);
    if (!drawn) throw new Error('The resize must start on the drawn neighbour');
    resize.finishResize(RESOURCE_B);
    store.getState().syncProjection([node(RESOURCE_B, drawn.x, drawn.y)], []);
    store.getState().changeNodes(moving(RESOURCE_B, drawn.x + 5, drawn.y));
    store.getState().changeNodes(settled(RESOURCE_B, drawn.x, drawn.y));
    expect(authoring.mapPlacement().get(RESOURCE_B)).toMatchObject({ x: 300, y: 20 });
    resize.beginResize(RESOURCE_B);
    expect(store.getState().resizeDraft?.placement.get(RESOURCE_B)).toEqual(drawn);
  });

  it('leaves a neighbour displaced after a click or a refused drop', () => {
    const authored = Placement.fromEntries([
      [RESOURCE_A, { x: 10, y: 20 }],
      [RESOURCE_B, { x: 300, y: 20 }],
    ]);
    const spy = authoringSpy({ mapPlacement: authored });
    const store = createRenderAdapter({
      ...spy.authoring,
      complete: (completion) => {
        spy.authoring.complete(completion);
        return { kind: 'refused', refusal: { code: 'exclusive-work-running' } };
      },
    });
    const { resourceResize: resize } = store.getState();
    resize.drawEditors(new Map([[RESOURCE_A, { suggestedSize: { width: 640, height: 360 } }]]));
    const draw = () => store.getState().editorDrawing.draw(authored);
    const neighbour = draw().get(RESOURCE_B);
    if (!neighbour) throw new Error('Expected the drawn neighbour');
    expect(neighbour.x).toBeGreaterThan(300);
    store.getState().syncProjection([node(RESOURCE_B, neighbour.x, neighbour.y)], []);
    store.getState().changeNodes(settled(RESOURCE_B, neighbour.x, neighbour.y));
    expect(spy.completions).toHaveLength(0);
    expect(draw().get(RESOURCE_B)).toEqual(neighbour);

    completeDrag(store, RESOURCE_B, 350, 20);
    expect(spy.completions).toHaveLength(1);
    expect(draw().get(RESOURCE_B)).toEqual(neighbour);
    expect(store.getState().renderedPlacement()?.get(RESOURCE_B)).toMatchObject({
      x: neighbour.x,
      y: neighbour.y,
    });

    resize.drawEditors(new Map());
    expect(draw().get(RESOURCE_B)?.x).toBe(300);
  });

  it('returns a refused drop to its stored position when no editor is drawn', () => {
    const authored = Placement.fromEntries([
      [RESOURCE_A, { x: 10, y: 20 }],
      [RESOURCE_B, { x: 300, y: 20 }],
    ]);
    const spy = authoringSpy({ mapPlacement: authored });
    const store = createRenderAdapter({
      ...spy.authoring,
      complete: (completion) => {
        spy.authoring.complete(completion);
        return { kind: 'refused', refusal: { code: 'exclusive-work-running' } };
      },
    });
    store.getState().syncProjection(PROJECTED, []);

    completeDrag(store, RESOURCE_B, 350, 60);

    expect(spy.completions).toHaveLength(1);
    expect(store.getState().renderedPlacement()?.get(RESOURCE_B)).toMatchObject({
      x: 300,
      y: 20,
    });
  });

  it('returns a queued drop the drain refuses after a selection redraws the projection', () => {
    const authored = Placement.fromEntries([
      [RESOURCE_A, { x: 10, y: 20 }],
      [RESOURCE_B, { x: 300, y: 20 }],
    ]);
    const spy = authoringSpy({ mapPlacement: authored });
    let finishDrop: Settle | undefined;
    const store = createRenderAdapter({
      ...spy.authoring,
      complete: (_completion, settle) => {
        finishDrop = settle;
        return { kind: 'queued' };
      },
    });
    store
      .getState()
      .resourceResize.drawEditors(
        new Map([[RESOURCE_A, { suggestedSize: { width: 640, height: 360 } }]]),
      );
    const neighbour = store.getState().editorDrawing.draw(authored).get(RESOURCE_B);
    if (!neighbour) throw new Error('Expected the drawn neighbour');
    store
      .getState()
      .syncProjection([node(RESOURCE_A, 10, 20), node(RESOURCE_B, neighbour.x, neighbour.y)], []);

    completeDrag(store, RESOURCE_B, 350, 60);
    store.getState().changeNodes([{ type: 'select', id: RESOURCE_A, selected: true }]);
    finishDrop?.({ kind: 'refused', refusal: { code: 'exclusive-work-running' } });

    expect(store.getState().renderedPlacement()?.get(RESOURCE_B)).toMatchObject({
      x: neighbour.x,
      y: neighbour.y,
    });
  });

  it.each([false, true])(
    'applies accepted drops only to their editor session (edit restarted: %s)',
    (restart) => {
      const authored = Placement.fromEntries([
        [RESOURCE_A, { x: 10, y: 20 }],
        [RESOURCE_B, { x: 350, y: 20 }],
        [RESOURCE_C, { x: 350, y: 100 }],
      ]);
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter({
        ...spy.authoring,
        complete: (completion) => {
          if (completion.kind === 'settled-resource-movement' && completion.moved.has(RESOURCE_B)) {
            if (restart) {
              resize.drawEditors(new Map());
              resize.drawEditors(editors);
            }
            completeDrag(store, RESOURCE_C, 350, 100);
          }
          return spy.authoring.complete(completion);
        },
      });
      const resize = store.getState().resourceResize;
      const editors = new Map([[RESOURCE_A, { suggestedSize: { width: 640, height: 360 } }]]);
      resize.drawEditors(editors);
      store.getState().syncProjection([node(RESOURCE_B, 740, 20), node(RESOURCE_C, 740, 100)], []);
      completeDrag(store, RESOURCE_B, 350, 20);
      resize.drawEditors(editors, { width: 500, height: 300 });
      resize.beginResize(RESOURCE_B);
      const drawn = store.getState().resizeDraft?.placement;
      expect(drawn?.get(RESOURCE_C)?.x).toBe(350);
      if (restart) expect(drawn?.get(RESOURCE_B)?.x).toBeGreaterThan(350);
      else expect(drawn?.get(RESOURCE_B)?.x).toBe(350);
    },
  );

  it.each([false, true])(
    'handles a queued drop settling after the editor changes (edit restarted: %s)',
    (restart) => {
      const authored = Placement.fromEntries([
        [RESOURCE_A, { x: 10, y: 20 }],
        [RESOURCE_B, { x: 350, y: 20 }],
      ]);
      const spy = authoringSpy({ mapPlacement: authored });
      let finishDrop: Settle | undefined;
      const store = createRenderAdapter({
        ...spy.authoring,
        complete: (_completion, settle) => {
          finishDrop = settle;
          return { kind: 'queued' };
        },
      });
      const { resourceResize: resize } = store.getState();
      const editors = new Map([[RESOURCE_A, { suggestedSize: { width: 640, height: 360 } }]]);
      resize.drawEditors(editors);
      store.getState().syncProjection([node(RESOURCE_B, 730, 20)], []);
      completeDrag(store, RESOURCE_B, 350, 20);

      if (restart) {
        resize.drawEditors(new Map());
        resize.drawEditors(editors);
      }
      resize.drawEditors(editors, { width: 500, height: 300 });
      finishDrop?.({ kind: 'completed' });

      const drawn = store.getState().editorDrawing.draw(authored);
      expect(drawn.get(RESOURCE_B)?.x).toBe(restart ? 590 : 350);
    },
  );

  it('authors every deliberate drop in a group while an editor is drawn', () => {
    const { authoring, store } = sparsePositionedAdapter();
    const resize = store.getState().resourceResize;
    resize.drawEditors(new Map([[RESOURCE_A, { suggestedSize: { width: 640, height: 360 } }]]));
    const drawn = store.getState().editorDrawing.draw(authoring.mapPlacement());
    store.getState().syncProjection(
      [...drawn].map(([id, at]) => node(id, at.x, at.y)),
      [],
    );
    store.getState().changeNodes([...moving(RESOURCE_A, 30, 40), ...moving(RESOURCE_B, 700, 40)]);
    store.getState().changeNodes([...settled(RESOURCE_A, 30, 40), ...settled(RESOURCE_B, 700, 40)]);
    expect(authoring.mapPlacement().get(RESOURCE_A)).toMatchObject({ x: 30, y: 40 });
    expect(authoring.mapPlacement().get(RESOURCE_B)).toMatchObject({ x: 700, y: 40 });
    resize.beginResize(RESOURCE_B);
    expect(store.getState().resizeDraft?.placement.get(RESOURCE_B)).toMatchObject({
      x: 700,
      y: 40,
    });
  });

  it('keeps a newly connected Resource at the pointer while editing', () => {
    const { store, authoring } = sparsePositionedAdapter(mintingIds(CREATED_RESOURCE_ID));
    store.getState().syncProjection(PROJECTED, []);
    const resize = store.getState().resourceResize;
    resize.drawEditors(new Map([[RESOURCE_A, { suggestedSize: { width: 640, height: 360 } }]]));
    const point = { x: 700, y: 20 };
    expect(connections(store, authoring).createAndConnect(RESOURCE_B, point, null)).toEqual({
      kind: 'completed',
      resourceId: CREATED_RESOURCE_ID,
    });
    expect(authoring.mapPlacement().get(CREATED_RESOURCE_ID)).toMatchObject(point);
    const drawn = store.getState().editorDrawing.draw(authoring.mapPlacement());
    expect(drawn.get(CREATED_RESOURCE_ID)).toMatchObject(point);
  });

  it('authors the exact drop when another Edit moves the dragged Resource', () => {
    const { store, authoring } = sparsePositionedAdapter();
    store.getState().syncProjection(PROJECTED, []);
    store.getState().changeNodes(moving(RESOURCE_B, 340, 20));
    authoring.complete({
      kind: 'settled-resource-movement',
      moved: new Map([[RESOURCE_B, { x: 320, y: 20 }]]),
    });
    store.getState().changeNodes(settled(RESOURCE_B, 350, 20));
    expect(authoring.mapPlacement().get(RESOURCE_B)).toMatchObject({ x: 350, y: 20 });
  });

  it('adds a newly created Resource without placing other omitted Resources', () => {
    const { session, store, authoring } = sparsePositionedAdapter(mintingIds(CREATED_RESOURCE_ID));
    store.getState().syncProjection(PROJECTED, []);

    expect(
      connections(store, authoring).createAndConnect(
        uuidSchema.parse(RESOURCE_A),
        { x: 420, y: 360 },
        null,
      ),
    ).toEqual({ kind: 'completed', resourceId: CREATED_RESOURCE_ID });

    expect(session.getState().working.document.maps?.[0]?.positions).toEqual({
      [RESOURCE_A]: { x: 10, y: 20 },
      [RESOURCE_B]: { x: 300, y: 20 },
      [CREATED_RESOURCE_ID]: { x: 420, y: 360 },
    });
  });

  /*
   * Authoring owns eligibility; the coordinator only asks. A refusal has to stop
   * before anything completes — a gesture Authoring rejected would otherwise
   * still author one as a side effect.
   */
  it('completes nothing for a connection Authoring refuses', () => {
    const spy = authoringSpy({ refusing: 'connect' });
    const store = createRenderAdapter(spy.authoring);
    store.getState().syncProjection(PROJECTED, []);
    const published = store.getState().projection;

    expect(
      connections(store, spy.authoring).connect(
        uuidSchema.parse(RESOURCE_A),
        uuidSchema.parse(RESOURCE_B),
        PROJECTED,
      ),
      // The refusal travels with the outcome, so nothing asks eligibility a
      // second time to recover the identity it already had — and it travels
      // structured, because the sentence is the surface's (ADR 0057).
    ).toEqual({ kind: 'refused', refusal: { code: 'edge-resource-outside-map' } });

    expect(spy.completions).toEqual([]);
    expect(store.getState().projection).toBe(published);
  });

  it('completes nothing for a created Resource Authoring refuses', () => {
    const spy = authoringSpy({ refusing: 'create-and-connect' });
    const store = createRenderAdapter(spy.authoring);
    store.getState().syncProjection(PROJECTED, []);

    expect(
      connections(store, spy.authoring).createAndConnect(
        uuidSchema.parse(RESOURCE_A),
        { x: 420, y: 360 },
        null,
      ),
    ).toEqual({ kind: 'refused', refusal: { code: 'edge-resource-outside-map' } });

    expect(spy.completions).toEqual([]);
  });

  it('applies projected rect and stacking to an existing live node', () => {
    const spy = authoringSpy();
    const store = createRenderAdapter(spy.authoring);

    const closed = node(RESOURCE_A, 10, 20);
    closed.width = 260;
    closed.height = 146;
    store.getState().syncProjection([closed], []);

    const opened = node(RESOURCE_A, 40, 60);
    opened.width = 560;
    opened.height = 420;
    opened.zIndex = 10;
    opened.data.mapContent = { open: true };
    store.getState().syncProjection([opened], []);

    expect(store.getState().projection?.nodes[0]).toMatchObject({
      position: { x: 40, y: 60 },
      width: 560,
      height: 420,
      zIndex: 10,
      data: { mapContent: { open: true } },
    });
  });

  /**
   * The canvas holds the resize capability across a live gesture — it is a
   * dependency of the memo that builds every node's data, and React Flow's own
   * resize control re-registers its drag handler whenever the callbacks built
   * from it change identity. Zustand merges every partial into a fresh state
   * object, so the capability has to be a value of its own rather than the
   * state that carries it.
   */
  it('answers one resize capability across writes resize knows nothing about', () => {
    const spy = authoringSpy({
      mapPlacement: Placement.fromEntries([
        [RESOURCE_A, { x: 10, y: 20, size: { width: 500, height: 360 } }],
      ]),
    });
    const store = createRenderAdapter(spy.authoring);
    const capability = store.getState().resourceResize;

    store.getState().syncProjection(PROJECTED, []);
    store.getState().selectResource(RESOURCE_A);
    completeDrag(store, RESOURCE_A, 111, 222);

    expect(store.getState().resourceResize).toBe(capability);
    // Still the live capability and not a snapshot of one: the canvas holds it
    // from before the gesture and the store has to answer that same value.
    capability.beginResize(RESOURCE_A);
    expect(store.getState().resizeDraft?.resourceId).toBe(RESOURCE_A);
  });

  it('previews the resizing Resource and nobody else, and completes only its final size', () => {
    // The draft layers the proposed size over the authored Placement and
    // nothing more. B keeps its authored coordinate through the whole gesture
    // although A grows past it, because a Resource's neighbours do not move until
    // the Edit lands (ADR 0084) — there is no derived layer to preview.
    // This is why the render adapter holds no `move` draft: a dragged Resource
    // displaces nobody either.
    const authored = Placement.fromEntries([
      [RESOURCE_A, { x: 10, y: 20, size: { width: 500, height: 360 } }],
      [RESOURCE_B, { x: 300, y: 200 }],
    ]);
    const spy = authoringSpy({ mapPlacement: authored });
    const store = createRenderAdapter(spy.authoring);

    store.getState().resourceResize.beginResize(RESOURCE_A);
    store.getState().resourceResize.previewResize(RESOURCE_A, { width: 620, height: 440 });

    expect(store.getState().resizeDraft).toEqual({
      resourceId: RESOURCE_A,
      requestedSize: { width: 620, height: 440 },
      placement: Placement.fromEntries([
        [RESOURCE_A, { x: 10, y: 20, size: { width: 620, height: 440 } }],
        [RESOURCE_B, { x: 300, y: 200 }],
      ]),
    });
    expect(spy.completions).toEqual([]);

    store.getState().resourceResize.finishResize(RESOURCE_A);

    expect(spy.completions).toEqual([
      { kind: 'resized-resource', resourceId: RESOURCE_A, size: { width: 620, height: 440 } },
    ]);
    expect(store.getState().resizeDraft).toBeNull();
  });

  describe('a Resource edited (ADR 0178)', () => {
    const authored = Placement.fromEntries([
      [
        RESOURCE_A,
        {
          x: 10,
          y: 20,
          size: { width: 300, height: 200 },
          editSize: { width: 640, height: 360 },
        },
      ],
      [RESOURCE_B, { x: 300, y: 200, size: { width: 300, height: 200 } }],
    ]);

    it('is drawn at its Edit size, or at its size with none stored, from its top-left', () => {
      const drawn = editorPlacement(
        authored,
        new Map([
          [RESOURCE_A, {}],
          [RESOURCE_B, {}],
        ]),
      );
      expect(drawn.get(RESOURCE_A)).toMatchObject({
        x: 10,
        y: 20,
        size: { width: 640, height: 360 },
      });
      expect(drawn.get(RESOURCE_B)).toMatchObject({
        x: 300,
        y: 200,
        size: { width: 300, height: 200 },
      });
      expect(editorPlacement(authored, new Map())).toBe(authored);
    });

    it('uses the suggested width and height when no Edit size is stored', () => {
      const drawn = editorPlacement(
        authored,
        new Map([[RESOURCE_B, { suggestedSize: { width: 640, height: 120 } }]]),
      );
      expect(drawn.get(RESOURCE_B)?.size).toEqual({ width: 640, height: 120 });
      // A stored Edit size wins over a hint.
      expect(
        editorPlacement(
          authored,
          new Map([[RESOURCE_A, { suggestedSize: { width: 900, height: 900 } }]]),
        ).get(RESOURCE_A)?.size,
      ).toEqual({ width: 640, height: 360 });
    });

    it('draws the Resources it passes aside, by the Resize rule, and stores none of it', () => {
      const withNeighbours = Placement.fromEntries([...authored, [RESOURCE_C, { x: 400, y: 20 }]]);
      const drawn = editorPlacement(withNeighbours, new Map([[RESOURCE_A, {}]]));
      // The same displacement a Resize from the size to the Edit size makes.
      const resized = Placement.displace(
        withNeighbours,
        RESOURCE_A,
        { width: 300, height: 200 },
        { width: 640, height: 360 },
      );
      expect(drawn.get(RESOURCE_C)).toEqual(resized.get(RESOURCE_C));
      expect(drawn.get(RESOURCE_C)).toMatchObject({ x: 740, y: 20 });
      // A capped editor passes only as far as it is drawn.
      expect(
        editorPlacement(withNeighbours, new Map([[RESOURCE_A, {}]]), {
          width: 500,
          height: 300,
        }).get(RESOURCE_C),
      ).toMatchObject({ x: 600, y: 20 });
      // The Map's own placement is untouched, and with no editor it is drawn.
      expect(withNeighbours.get(RESOURCE_C)).toMatchObject({ x: 400, y: 20 });
      expect(editorPlacement(withNeighbours, new Map())).toBe(withNeighbours);
    });

    it('applies the signed Resize displacement on each axis', () => {
      const placement = Placement.fromEntries([
        [
          RESOURCE_A,
          {
            x: 0,
            y: 0,
            size: { width: 640, height: 200 },
            editSize: { width: 300, height: 360 },
          },
        ],
        [RESOURCE_B, { x: 700, y: 0 }],
        [RESOURCE_C, { x: 0, y: 400 }],
      ]);
      const drawn = editorPlacement(placement, new Map([[RESOURCE_A, {}]]));
      expect(drawn.get(RESOURCE_A)?.size).toEqual({ width: 300, height: 360 });
      expect(drawn.get(RESOURCE_B)).toMatchObject({ x: 360, y: 0 });
      expect(drawn.get(RESOURCE_C)).toMatchObject({ x: 0, y: 560 });
    });

    it('is drawn capped at the visible canvas, which stores nothing', () => {
      const drawn = editorPlacement(authored, new Map([[RESOURCE_A, {}]]), {
        width: 500,
        height: 300,
      });
      expect(drawn.get(RESOURCE_A)).toMatchObject({
        size: { width: 500, height: 300 },
        editSize: { width: 640, height: 360 },
      });
    });

    it('resizes from its Edit size and writes it, never its size', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]));
      expect(store.getState().editorDrawing.editors).toEqual(new Map([[RESOURCE_A, {}]]));

      store.getState().resourceResize.beginResize(RESOURCE_A);
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)?.size).toEqual({
        width: 640,
        height: 360,
      });
      store.getState().resourceResize.previewResize(RESOURCE_A, { width: 700, height: 400 });
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)?.size).toEqual({
        width: 700,
        height: 400,
      });
      store.getState().resourceResize.finishResize(RESOURCE_A);

      expect(spy.completions).toEqual([
        { kind: 'resized-editor', resourceId: RESOURCE_A, editSize: { width: 700, height: 400 } },
      ]);
    });

    it('writes its size again once it is no longer edited', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]));
      store.getState().resourceResize.drawEditors(new Map());
      store.getState().resourceResize.beginResize(RESOURCE_A);
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)?.size).toEqual({
        width: 300,
        height: 200,
      });
      store.getState().resourceResize.previewResize(RESOURCE_A, { width: 320, height: 220 });
      store.getState().resourceResize.finishResize(RESOURCE_A);
      expect(spy.completions).toEqual([
        { kind: 'resized-resource', resourceId: RESOURCE_A, size: { width: 320, height: 220 } },
      ]);
    });

    it('drops a resize under way when its Resource stops being edited', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]));
      store.getState().resourceResize.beginResize(RESOURCE_A);
      store.getState().resourceResize.previewResize(RESOURCE_A, { width: 700, height: 400 });
      store.getState().resourceResize.drawEditors(new Map());
      expect(store.getState().resizeDraft).toBeNull();
      store.getState().resourceResize.finishResize(RESOURCE_A);
      expect(spy.completions).toEqual([]);
    });

    it('drops a resize under way when its Resource starts being edited', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      store.getState().resourceResize.beginResize(RESOURCE_A);
      store.getState().resourceResize.previewResize(RESOURCE_A, { width: 320, height: 220 });
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]));
      expect(store.getState().resizeDraft).toBeNull();
      store.getState().resourceResize.finishResize(RESOURCE_A);
      expect(spy.completions).toEqual([]);
    });

    it('keeps a resize under way when another Resource starts being edited', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      store.getState().resourceResize.beginResize(RESOURCE_A);
      store.getState().resourceResize.previewResize(RESOURCE_A, { width: 320, height: 220 });
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_B, {}]]));
      store.getState().resourceResize.finishResize(RESOURCE_A);
      expect(spy.completions).toEqual([
        { kind: 'resized-resource', resourceId: RESOURCE_A, size: { width: 320, height: 220 } },
      ]);
    });

    it('redraws a resize under way of another Resource when an editor ends', () => {
      const withNeighbour = Placement.fromEntries([...authored, [RESOURCE_C, { x: 400, y: 20 }]]);
      const spy = authoringSpy({ mapPlacement: withNeighbour });
      const store = createRenderAdapter(spy.authoring);
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]));
      store.getState().resourceResize.beginResize(RESOURCE_C);
      store.getState().resourceResize.previewResize(RESOURCE_C, { width: 120, height: 80 });
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_C)).toMatchObject({ x: 740 });

      store.getState().resourceResize.drawEditors(new Map());

      const placement = store.getState().resizeDraft?.placement;
      expect(placement?.get(RESOURCE_C)).toMatchObject({
        x: 400,
        y: 20,
        size: { width: 120, height: 80 },
      });
      expect(placement?.get(RESOURCE_A)?.size).toEqual({ width: 300, height: 200 });
      store.getState().resourceResize.finishResize(RESOURCE_C);
      expect(spy.completions).toEqual([
        { kind: 'resized-resource', resourceId: RESOURCE_C, size: { width: 120, height: 80 } },
      ]);
    });

    it('redraws a resize under way of another Resource when an editor begins', () => {
      const withNeighbour = Placement.fromEntries([...authored, [RESOURCE_C, { x: 400, y: 20 }]]);
      const store = createRenderAdapter(authoringSpy({ mapPlacement: withNeighbour }).authoring);
      store.getState().resourceResize.beginResize(RESOURCE_C);

      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]));

      const placement = store.getState().resizeDraft?.placement;
      expect(placement?.get(RESOURCE_C)).toMatchObject({ x: 740, y: 20 });
      expect(placement?.get(RESOURCE_A)?.size).toEqual({ width: 640, height: 360 });
    });

    it('keeps the editors it holds when told the same ones again', () => {
      const store = createRenderAdapter(authoringSpy({ mapPlacement: authored }).authoring);
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]));
      const held = store.getState().editorDrawing.editors;
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]));
      expect(store.getState().editorDrawing.editors).toBe(held);
    });

    it('holds the visible canvas the canvas tells it, and keeps it while it is the same', () => {
      const store = createRenderAdapter(authoringSpy({ mapPlacement: authored }).authoring);
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]), {
        width: 500,
        height: 300,
      });
      const visible = store.getState().editorDrawing.visibleCanvas;
      expect(visible).toEqual({ width: 500, height: 300 });
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]), {
        width: 500,
        height: 300,
      });
      expect(store.getState().editorDrawing.visibleCanvas).toBe(visible);
      store.getState().resourceResize.beginResize(RESOURCE_A);
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)?.size).toEqual({
        width: 500,
        height: 300,
      });
    });

    it('drops a resize under way when the visible canvas changes', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      const editors = new Map([[RESOURCE_A, {}]]);
      store.getState().resourceResize.drawEditors(editors, { width: 500, height: 300 });
      store.getState().resourceResize.beginResize(RESOURCE_A);
      store.getState().resourceResize.previewResize(RESOURCE_A, { width: 520, height: 320 });
      store.getState().resourceResize.drawEditors(editors, { width: 400, height: 250 });
      expect(store.getState().resizeDraft).toBeNull();
      store.getState().resourceResize.finishResize(RESOURCE_A);
      expect(spy.completions).toEqual([]);
    });

    it('keeps a resize of a Resource not edited when the visible canvas changes', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      const editors = new Map([[RESOURCE_A, {}]]);
      store.getState().resourceResize.drawEditors(editors, { width: 500, height: 300 });
      store.getState().resourceResize.beginResize(RESOURCE_B);
      store.getState().resourceResize.previewResize(RESOURCE_B, { width: 320, height: 220 });
      store.getState().resourceResize.drawEditors(editors, { width: 400, height: 250 });
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)?.size).toEqual({
        width: 400,
        height: 250,
      });
      store.getState().resourceResize.finishResize(RESOURCE_B);
      expect(spy.completions).toEqual([
        { kind: 'resized-resource', resourceId: RESOURCE_B, size: { width: 320, height: 220 } },
      ]);
    });

    it('releases a capped editor without storing a size when the handle was only pressed', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      const resize = store.getState().resourceResize;
      resize.drawEditors(new Map([[RESOURCE_A, {}]]), { width: 200, height: 120 });
      resize.beginResize(RESOURCE_A);
      resize.finishResize(RESOURCE_A);
      expect(store.getState().resizeDraft).toBeNull();
      expect(spy.completions).toEqual([]);
    });

    it.each([
      { resource: RESOURCE_A, suggestedSize: undefined, height: 360 },
      { resource: RESOURCE_B, suggestedSize: { width: 500, height: 600 }, height: 600 },
      { resource: RESOURCE_B, suggestedSize: undefined, height: 200 },
    ])(
      'retains the uncapped height $height when only the drawn width changes',
      ({ resource, suggestedSize, height }) => {
        const spy = authoringSpy({ mapPlacement: authored });
        const resize = createRenderAdapter(spy.authoring).getState().resourceResize;
        resize.drawEditors(new Map([[resource, suggestedSize ? { suggestedSize } : {}]]), {
          width: 280,
          height: 160,
        });
        resize.beginResize(resource);
        resize.previewResize(resource, { width: 265, height: 170 });
        resize.finishResize(resource);
        expect(spy.completions).toEqual([
          { kind: 'resized-editor', resourceId: resource, editSize: { width: 265, height } },
        ]);
      },
    );

    it.each([400, 200])(
      'retains the suggested width on a first height-only resize in a %i-wide viewport',
      (width) => {
        const spy = authoringSpy({ mapPlacement: authored });
        const resize = createRenderAdapter(spy.authoring).getState().resourceResize;
        const suggestedSize = { width: 600, height: 300 };
        resize.drawEditors(new Map([[RESOURCE_B, { suggestedSize }]]), { width, height: 500 });
        resize.beginResize(RESOURCE_B);
        resize.previewResize(RESOURCE_B, { width: Math.max(width, 260), height: 350 });
        resize.finishResize(RESOURCE_B);
        expect(spy.completions).toEqual([
          { kind: 'resized-editor', resourceId: RESOURCE_B, editSize: { width: 600, height: 350 } },
        ]);
      },
    );

    it('stores a valid Edit size when a bottom-edge resize leaves a narrow suggestion untouched', () => {
      const { authoring, store } = sparsePositionedAdapter();
      const resize = store.getState().resourceResize;
      resize.drawEditors(new Map([[RESOURCE_B, { suggestedSize: { width: 220, height: 600 } }]]), {
        width: 200,
        height: 400,
      });
      resize.beginResize(RESOURCE_B);
      const start = store.getState().resizeDraft?.placement;
      expect(start?.get(RESOURCE_B)?.size).toEqual({ width: 200, height: 400 });
      resize.previewResize(RESOURCE_B, { width: 260, height: 350 });
      const preview = store.getState().resizeDraft?.placement;
      expect(preview?.get(RESOURCE_A)).toEqual(start?.get(RESOURCE_A));
      expect(preview?.get(RESOURCE_B)?.size).toEqual({ width: 200, height: 350 });
      resize.finishResize(RESOURCE_B);
      expect(authoring.mapPlacement().get(RESOURCE_B)?.editSize).toEqual({
        width: 260,
        height: 350,
      });
    });

    it('cannot widen a narrow editor on an axis whose visible canvas is below Closed Size', () => {
      const spy = authoringSpy({ mapPlacement: authored });
      const store = createRenderAdapter(spy.authoring);
      const resize = store.getState().resourceResize;
      resize.drawEditors(new Map([[RESOURCE_B, { suggestedSize: { width: 120, height: 600 } }]]), {
        width: 200,
        height: 400,
      });
      resize.beginResize(RESOURCE_B);
      resize.previewResize(RESOURCE_B, { width: 260, height: 350 });
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_B)?.size).toEqual({
        width: 120,
        height: 350,
      });
      resize.previewResize(RESOURCE_B, { width: 260, height: 400 });
      resize.finishResize(RESOURCE_B);
      expect(spy.completions).toEqual([]);
    });

    it('stores nothing when an outward resize cannot change the drawn editor', () => {
      const large = Placement.fromEntries([
        [
          RESOURCE_A,
          {
            x: 10,
            y: 20,
            size: { width: 300, height: 200 },
            editSize: { width: 6000, height: 4000 },
          },
        ],
      ]);
      const spy = authoringSpy({ mapPlacement: large });
      const store = createRenderAdapter(spy.authoring);
      store.getState().resourceResize.drawEditors(new Map([[RESOURCE_A, {}]]), {
        width: 900,
        height: 700,
      });
      store.getState().resourceResize.beginResize(RESOURCE_A);
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)?.size).toEqual({
        width: 900,
        height: 700,
      });
      store.getState().resourceResize.previewResize(RESOURCE_A, { width: 905, height: 705 });
      expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)?.size).toEqual({
        width: 900,
        height: 700,
      });
      store.getState().resourceResize.finishResize(RESOURCE_A);
      expect(spy.completions).toEqual([]);
    });
  });

  it('previews and completes a resize of a Closed Resource, keeping it Closed', () => {
    const authored = Placement.fromEntries([[RESOURCE_A, { x: 10, y: 20 }]]);
    const spy = authoringSpy({ mapPlacement: authored });
    const store = createRenderAdapter(spy.authoring);

    store.getState().resourceResize.beginResize(RESOURCE_A);
    expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)).toMatchObject({ x: 10, y: 20 });
    store.getState().resourceResize.previewResize(RESOURCE_A, { width: 280, height: 166 });

    expect(store.getState().resizeDraft?.placement.get(RESOURCE_A)).toEqual({
      x: 10,
      y: 20,
      size: { width: 280, height: 166 },
    });

    store.getState().resourceResize.finishResize(RESOURCE_A);

    expect(spy.completions).toEqual([
      { kind: 'resized-resource', resourceId: RESOURCE_A, size: { width: 280, height: 166 } },
    ]);
  });

  /**
   * A resize draft leaves the live nodes alone. Nothing rejects a node-only
   * rect here because React Flow never proposes one: its resize control emits
   * that `dimensions` change from the callback `shouldResize` gates, and the
   * Resource refuses every frame while still handing the rect on. What proves that
   * end of it is the real control under a real gesture, in
   * `SpaceCanvas.test.tsx`; what this holds is that the draft alone does not
   * touch the published projection.
   */
  it('leaves the published projection alone while the resize draft grows', () => {
    const authored = Placement.fromEntries([
      [RESOURCE_A, { x: 10, y: 20, size: { width: 500, height: 360 } }],
      [RESOURCE_B, { x: 300, y: 200 }],
    ]);
    const store = createRenderAdapter(authoringSpy({ mapPlacement: authored }).authoring);
    const open = node(RESOURCE_A, 10, 20);
    open.width = 500;
    open.height = 360;
    store.getState().syncProjection([open, node(RESOURCE_B, 300, 200)], [EDGE]);
    const beforeDraftProjection = store.getState().projection;

    store.getState().resourceResize.beginResize(RESOURCE_A);
    store.getState().resourceResize.previewResize(RESOURCE_A, { width: 620, height: 440 });

    expect(store.getState().projection).toBe(beforeDraftProjection);
    expect(store.getState().projection?.nodes[0]).toMatchObject({ width: 500, height: 360 });
  });

  it('discards the complete resize draft without an Edit when the gesture is cancelled', () => {
    const spy = authoringSpy({
      mapPlacement: Placement.fromEntries([
        [RESOURCE_A, { x: 10, y: 20, size: { width: 500, height: 360 } }],
      ]),
    });
    const store = createRenderAdapter(spy.authoring);

    store.getState().resourceResize.beginResize(RESOURCE_A);
    store.getState().resourceResize.previewResize(RESOURCE_A, { width: 620, height: 440 });
    store.getState().resourceResize.cancelResize(RESOURCE_A);

    expect(store.getState().resizeDraft).toBeNull();
    expect(spy.completions).toEqual([]);
  });

  it('keeps an in-flight drag position while applying projected Open geometry', () => {
    const spy = authoringSpy();
    const store = createRenderAdapter(spy.authoring);

    store.getState().syncProjection([node(RESOURCE_A, 10, 20)], []);
    store.getState().changeNodes(moving(RESOURCE_A, 111, 222));

    const opened = node(RESOURCE_A, 40, 60);
    opened.width = 560;
    opened.height = 420;
    opened.zIndex = 10;
    opened.data.mapContent = { open: true };
    store.getState().syncProjection([opened], []);

    expect(store.getState().projection?.nodes[0]).toMatchObject({
      position: { x: 111, y: 222 },
      width: 560,
      height: 420,
      zIndex: 10,
      data: { mapContent: { open: true } },
    });
  });

  it('completes no Edit for a drag that returns to where it began', () => {
    const spy = authoringSpy();
    const store = createRenderAdapter(spy.authoring);
    store.getState().syncProjection([node(RESOURCE_A, 10, 20)], []);

    // React Flow reports a drag as many moving frames and one settled frame, and
    // the settled frame is measured against the *gesture's* start, not the
    // previous frame. `dragOrigins` is what retains that start across the two
    // callbacks; without it the comparison falls back to the last moving frame,
    // and a resource put back where it came from reads as moved — persisting an Edit
    // the author did not make.
    store.getState().changeNodes(moving(RESOURCE_A, 500, 400));
    store.getState().changeNodes(settled(RESOURCE_A, 10, 20));

    expect(spy.completions).toEqual([]);
    expect(store.getState().projection?.nodes[0]?.position).toEqual({ x: 10, y: 20 });
  });

  it('publishes nothing new for a change aimed at a node it does not own', () => {
    const spy = authoringSpy();
    const store = createRenderAdapter(spy.authoring);
    store.getState().syncProjection([node(RESOURCE_A, 10, 20)], []);
    const published = store.getState().projection;

    store
      .getState()
      .changeNodes([
        { type: 'dimensions', id: RESOURCE_C, dimensions: { width: 240, height: 120 } },
      ]);

    // React Flow measures everything it renders and reports a `dimensions`
    // change for it, while `applyNodeChanges` always returns a fresh array. An
    // unowned node's change therefore round-trips into a re-sync that measures
    // it again, forever. Holding the published value's identity is what breaks
    // that loop, so identity — not equality — is the assertion.
    expect(store.getState().projection).toBe(published);
  });

  it('takes neither a selection nor a settled move from an embedded node in a mixed batch', () => {
    // One React Flow instance draws the Map on the canvas and every embedded Map,
    // so a batch carries embedded placement ids beside the canvas Map's Resource
    // ids. Only a canvas Map node's own identity may reach the selection or a
    // movement Edit.
    const spy = authoringSpy();
    const store = createRenderAdapter(spy.authoring);
    store.getState().syncProjection([node(RESOURCE_A, 10, 20)], []);
    const embedded = embeddedNodeId(RESOURCE_B, RESOURCE_C);

    store
      .getState()
      .changeNodes([
        ...moving(RESOURCE_A, 500, 400),
        { type: 'position', id: embedded, position: { x: 0, y: 0 }, dragging: true },
      ]);
    store
      .getState()
      .changeNodes([
        { type: 'select', id: embedded, selected: true },
        ...settled(RESOURCE_A, 500, 400),
        { type: 'position', id: embedded, position: { x: 90, y: 90 }, dragging: false },
      ]);

    expect(store.getState().selection).toEqual({ kind: 'none' });
    expect(spy.completions).toEqual([
      {
        kind: 'settled-resource-movement',
        moved: new Map([[RESOURCE_A, { x: 500, y: 400 }]]),
      },
    ]);
  });

  it('takes no Edge selection from a selection change naming an Edge the projection never drew', () => {
    // React Flow reports selection changes for every Edge it renders, not only
    // the ones this projection synced, so a change naming any other id must
    // change nothing. What keeps an embedded Map's Edges out is their type, held
    // in embedded-map.test.ts; this covers only the lookup of the drawn Edge.
    const store = adapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);

    store
      .getState()
      .changeEdges([{ type: 'select', id: `${RESOURCE_C}:${EDGE.id}`, selected: true }]);

    expect(store.getState().selection).toEqual({ kind: 'none' });
  });

  it('completes a settled-resource-movement Edit for a drag that lands somewhere new', () => {
    const spy = authoringSpy();
    const store = createRenderAdapter(spy.authoring);
    store.getState().syncProjection(PROJECTED, [EDGE]);

    completeDrag(store, RESOURCE_A, 500, 400);

    expect(spy.completions).toEqual([
      {
        kind: 'settled-resource-movement',
        // Only the moved Resource's own drop point — B never moved, so it is not
        // carried at all, and Authoring reads its position from the Map.
        moved: new Map([[RESOURCE_A, { x: 500, y: 400 }]]),
      },
    ]);
  });

  /*
   * Completing comes before the connection is drawn. A completion that refuses
   * or throws — deriving a Space that fails intake is the realistic way —
   * would otherwise leave the connected styling published for an Edge the
   * Space never gained.
   */
  it('leaves the projected connection uncommitted when the completion fails', () => {
    const spy = authoringSpy();
    const failing: SurfaceAuthoring = {
      ...spy.authoring,
      complete: () => {
        throw new Error('Authoring produced an invalid Space');
      },
    };
    const store = createRenderAdapter(failing);
    store.getState().syncProjection(PROJECTED, []);
    const published = store.getState().projection;
    const projected = PROJECTED.map((resource) => ({ ...resource, className: 'connected' }));

    expect(() =>
      connections(store, failing).connect(
        uuidSchema.parse(RESOURCE_A),
        uuidSchema.parse(RESOURCE_B),
        projected,
      ),
    ).toThrow('Authoring produced an invalid Space');

    expect(store.getState().projection).toBe(published);
    expect(
      store.getState().projection?.nodes.every((resource) => resource.className !== 'connected'),
    ).toBe(true);
  });

  /*
   * `queued` is Authoring's answer to a completion made from inside its own
   * publication, and a React Flow event is never that — it arrives from the
   * browser's event loop with no Edit on the stack. So reaching it here is an
   * invariant violation rather than an interaction outcome: it is reported, and
   * the gesture ends having drawn nothing. Taking the canvas down mid-drag would
   * be the wrong answer to a diagnostic, and if the queued Edit does land, the
   * projection that follows it draws the Edge anyway.
   */
  it('reports and draws nothing when a completion at the React Flow seam is queued', () => {
    const spy = authoringSpy();
    const queueing: SurfaceAuthoring = {
      ...spy.authoring,
      complete: () => ({ kind: 'queued' }),
    };
    const store = createRenderAdapter(queueing);
    store.getState().syncProjection(PROJECTED, []);
    const published = store.getState().projection;
    const projected = PROJECTED.map((resource) => ({ ...resource, className: 'connected' }));
    const reported: unknown[] = [];

    expect(
      connections(store, queueing, (error) => reported.push(error)).connect(
        uuidSchema.parse(RESOURCE_A),
        uuidSchema.parse(RESOURCE_B),
        projected,
      ),
      // Not a refusal: the author is owed no sentence for a diagnostic, and a
      // message already on screen must not be wiped by one.
    ).toEqual({ kind: 'unavailable' });

    expect(reported).toHaveLength(1);
    expect(store.getState().projection).toBe(published);
    expect(
      store.getState().projection?.nodes.every((resource) => resource.className !== 'connected'),
    ).toBe(true);
  });

  /*
   * An embedded Map's live edit is an Interaction of the canvas, so it is
   * held beside `resizeDraft` rather than reported up through a callback prop:
   * this store is what re-renders the Space's command surface and the canvas
   * together, and every availability answer is derived once, above both of them
   * (`authoring-availability.ts`).
   */
  it('carries no embedded edit before the canvas has reported one', () => {
    expect(adapter().getState().editingEmbeddedMap).toBe(false);
  });

  it("takes the canvas's report of a live embedded edit and of its end", () => {
    const store = adapter();

    store.getState().reportEmbeddedMapEditing(true);
    expect(store.getState().editingEmbeddedMap).toBe(true);

    store.getState().reportEmbeddedMapEditing(false);
    expect(store.getState().editingEmbeddedMap).toBe(false);
  });

  /*
   * The canvas reports what it currently holds rather than a transition, so the
   * same answer arrives again whenever anything else about the embeddings
   * changes. Publishing a fresh state for it would notify every subscriber of
   * this store — the projection's readers included — for a fact none of them
   * has seen change.
   */
  it('publishes nothing for a report that says what the store already holds', () => {
    const store = adapter();
    const seen: boolean[] = [];
    store.subscribe((state) => seen.push(state.editingEmbeddedMap));

    store.getState().reportEmbeddedMapEditing(false);
    store.getState().reportEmbeddedMapEditing(true);
    store.getState().reportEmbeddedMapEditing(true);

    expect(seen).toEqual([true]);
  });

  /*
   * Accepting a stored Space replaces the working state without unmounting
   * anything, so this store is left holding a projection of Resources that may no
   * longer exist. Local placement cannot outlive the Space it belonged to
   * (ADR 0030).
   */
  it('drops the published projection when a replacement Space is opened', async () => {
    const { store, session, authoring, space } = storedSpaceAdapter();
    store.getState().syncProjection(PROJECTED, [EDGE]);
    completeDrag(store, RESOURCE_A, 500, 400);
    await vi.waitFor(() => expect(session.getState().persistence.kind).toBe('conflicted'));
    expect(
      authoring.complete({
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { open: true },
      }).kind,
    ).toBe('completed');
    store.getState().resourceResize.beginResize(RESOURCE_A);
    store.getState().resourceResize.previewResize(RESOURCE_A, { width: 620, height: 440 });
    expect(store.getState().projection).not.toBeNull();
    expect(store.getState().resizeDraft).not.toBeNull();

    expect(space.acceptStoredSpace()).toBeNull();

    expect(store.getState().projection).toBeNull();
    expect(store.getState().selection).toEqual({ kind: 'none' });
    expect(store.getState().resizeDraft).toBeNull();
  });
});
