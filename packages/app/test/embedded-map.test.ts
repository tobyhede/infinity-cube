import { describe, expect, it } from 'vitest';
import {
  EMPTY_ASSET_REF,
  SPACE_RESOURCE_EMBED_INSET,
  spaceSnapshotSchema,
  uuidSchema,
} from '@project/core';
import { loadSpaceSnapshot, Placement, positionedStrategy } from '@project/graph';
import {
  bareKindData,
  AUTHORING_HANDLE_DIAMETER,
  EMBEDDING_RESOURCE_Z_INDEX,
  ROUTED_EDGE_TYPE,
  type ResourceFlowNode,
} from '@project/react-flow-adapter';
import { CANVAS_RESOURCE_DRAG_TILT_DEGREES } from '@project/ui';
import { canvasProjection } from '../src/canvas-projection';
import {
  canvasNodeConnection,
  clipEmbeddedNode,
  constrainEmbeddedPosition,
  embeddedMap,
  embeddedNodeId,
  parseEmbeddedNodeId,
  withEmbeddedEdgeTypes,
  type EmbeddedParentProjection,
  type EmbeddedTilt,
} from '../src/embedded-map';
import { resolveMap } from '../src/map-resolution';
import { edgeSelectionOf } from '../src/render-adapter';
import { textAsset } from './markdown-texts';

const id = (value: number) =>
  uuidSchema.parse(`00000000-0000-4000-8000-${value.toString().padStart(12, '0')}`);
const SPACE = id(1);
const MAP = id(2);
const GRAPH = id(3);
const A = id(4);
const B = id(5);
const REFERENCE = id(6);
const PARENT = id(7);

async function projection(open = false) {
  const loaded = loadSpaceSnapshot(
    spaceSnapshotSchema.parse({
      id: SPACE,
      document: {
        version: 1,
        title: 'Target',
        defaultMap: MAP,
        maps: [
          {
            id: MAP,
            title: 'Map',
            kind: 'positioned',
            positions: {
              [A]: { x: 0, y: 0 },
              [B]: { x: 400, y: 0 },
              [REFERENCE]: open
                ? {
                    x: 0,
                    y: 300,
                    size: { width: 560, height: 420 },
                    content: { open: true },
                  }
                : { x: 0, y: 300 },
            },
            graphs: [{ id: GRAPH, title: 'Graph', edges: [{ from: A, to: B }] }],
          },
        ],
      },
      resources: [
        {
          id: A,
          document: { kind: 'markdown', title: 'A', content: { url: textAsset('Target content') } },
        },
        { id: B, document: { kind: 'markdown', title: 'B', content: { url: EMPTY_ASSET_REF } } },
        {
          id: REFERENCE,
          document: { kind: 'reference', title: 'Reference Resource', content: { target: A } },
        },
      ],
    }),
  );
  if (!loaded.ok) throw new Error('Invalid fixture');
  const resolved = resolveMap(loaded.space, MAP);
  const pending = canvasProjection(loaded.space, resolved);
  return pending.project(
    await positionedStrategy(Placement.fromMap(resolved.map))(pending.strategyGraph),
    {
      activeGraphId: GRAPH,
      selectedResourceId: null,
    },
  );
}

const parent = (source: ResourceFlowNode, width = 1000, height = 1000): ResourceFlowNode => {
  if (source.data.kind === 'image') throw new Error('The fixture parent is not an Image Resource');
  return {
    ...source,
    id: PARENT,
    width,
    height,
    position: { x: 800, y: 900 },
    zIndex: 10,
    data: { ...source.data, resourceId: PARENT, ...bareKindData('space') },
  };
};

async function draw(open = false, width = 1000, height = 1000) {
  const projected = await projection(open);
  const first = projected.nodes[0];
  if (first === undefined) throw new Error('No fixture Resource');
  return {
    projected,
    parent: parent(first, width, height),
    drawn: embeddedMap({
      parent: parent(first, width, height),
      projection: projected,
      offset: { x: 16, y: 42 },
      policy: 'authoring' as const,
    }),
  };
}

const embedded = (nodes: readonly ResourceFlowNode[], resourceId: string): ResourceFlowNode => {
  const node = nodes.find((candidate) => candidate.data.resourceId === resourceId);
  if (node === undefined) throw new Error('No embedded Resource');
  return node;
};

/** The region `embeddedMap` clips into when no narrower bounds are given. */
const view = (parent: {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
}) => ({
  top: SPACE_RESOURCE_EMBED_INSET.top,
  left: SPACE_RESOURCE_EMBED_INSET.left,
  right: (parent.width ?? 0) - SPACE_RESOURCE_EMBED_INSET.right,
  bottom: (parent.height ?? 0) - SPACE_RESOURCE_EMBED_INSET.bottom,
});

const projectionParent = (source: ResourceFlowNode): EmbeddedParentProjection => ({
  id: source.id,
  width: source.width,
  height: source.height,
  zIndex: source.zIndex,
});

const drawFrom = (
  source: ResourceFlowNode,
  projected: Awaited<ReturnType<typeof projection>>,
  bounds = view(source),
) =>
  embeddedMap({
    parent: projectionParent(source),
    projection: projected,
    offset: { x: 16, y: 42 },
    policy: 'authoring' as const,
    bounds,
  });

/** The same drawing as `draw`, carried through a lean the containing Resource is being dragged into. */
async function drawLeaning(tilt: EmbeddedTilt) {
  const projected = await projection();
  const first = projected.nodes[0];
  if (first === undefined) throw new Error('No fixture Resource');
  return embeddedMap({
    parent: projectionParent(parent(first)),
    projection: projected,
    offset: { x: 16, y: 42 },
    policy: 'authoring' as const,
    tilt,
  });
}

/** The containing Resource is at (800, 900) and 1000 square, so its centre is here. */
const CENTRE: EmbeddedTilt = {
  center: { x: 1300, y: 1400 },
  parentAbsolute: { x: 800, y: 900 },
  parentDrawn: { x: 800, y: 900 },
};

describe('an embedded production projection', () => {
  it('names each drawn Resource under the Space Resource, and under none where its name is empty', async () => {
    const { parent: containing, projected } = await draw();
    const drawnUnder = (title: string) =>
      embeddedMap({
        parent: { ...projectionParent(containing), title },
        projection: projected,
        offset: { x: 16, y: 42 },
        policy: 'authoring',
      }).nodes.map((node) => node.data.drawnWithin);
    expect(drawnUnder('Elsewhere').every((within) => within === 'Elsewhere')).toBe(true);
    // An untitled Space Resource names nothing, so the tab draws no " / " prefix.
    expect(drawnUnder('').every((within) => within === undefined)).toBe(true);
  });

  it.each([
    ['a blank name', '   ', undefined],
    ['an empty first line', '\nArchitecture', undefined],
    [
      'a Title of several lines, kept whole for its short Title',
      'Architecture\nv2',
      'Architecture\nv2',
    ],
  ])('names the Space Resource with %s as UI-55 asks', async (_case, title, expected) => {
    const { parent: containing, projected } = await draw();
    const drawn = embeddedMap({
      parent: { ...projectionParent(containing), title },
      projection: projected,
      offset: { x: 16, y: 42 },
      policy: 'authoring',
    }).nodes.map((node) => node.data.drawnWithin);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.every((within) => within === expected)).toBe(true);
  });

  it('does not reparent from the containing Resource canvas position', async () => {
    const { parent: initial, projected } = await draw();
    const before = drawFrom(initial, projected);
    const after = drawFrom(
      {
        ...initial,
        position: { x: initial.position.x + 120, y: initial.position.y + 80 },
      },
      projected,
    );
    expect(after).toEqual(before);
  });

  it('redraws when the containing Resource z-index changes', async () => {
    const { parent: initial, projected } = await draw();
    expect(drawFrom({ ...initial, zIndex: (initial.zIndex ?? 0) + 1 }, projected)).not.toEqual(
      drawFrom(initial, projected),
    );
  });

  it('stacks embedded Resources and Edges one above their containing Resource', async () => {
    const { projected, parent: containing } = await draw();
    for (const zIndex of [containing.zIndex, undefined]) {
      const drawn = embeddedMap({
        parent: { ...containing, zIndex },
        projection: projected,
        offset: { x: 16, y: 42 },
        policy: 'authoring',
      });
      // A containing Resource not yet raised stands at the embedding z-index.
      const above = (zIndex ?? EMBEDDING_RESOURCE_Z_INDEX) + 1;
      expect(drawn.nodes.length).toBeGreaterThan(0);
      expect(drawn.edges.length).toBeGreaterThan(0);
      for (const node of drawn.nodes) expect(node.zIndex).toBe(above);
      for (const edge of drawn.edges) expect(edge.zIndex).toBe(above);
    }
  });

  it('redraws when the target projection or ancestor bounds change', async () => {
    const { parent: initial, projected } = await draw();
    const before = drawFrom(initial, projected);
    const first = projected.nodes[0];
    if (first === undefined) throw new Error('No fixture Resource');
    const moved = {
      ...projected,
      nodes: [
        { ...first, position: { x: first.position.x + 24, y: first.position.y } },
        ...projected.nodes.slice(1),
      ],
    };
    expect(drawFrom(initial, moved)).not.toEqual(before);
    expect(drawFrom(initial, projected, { ...view(initial), right: 300 })).not.toEqual(before);
  });

  it('parents Resources and translates their authored positions without moving the source', async () => {
    const { drawn, projected } = await draw();
    expect(drawn.nodes.find((node) => node.data.resourceId === B)).toMatchObject({
      id: embeddedNodeId(PARENT, B),
      parentId: PARENT,
      position: { x: 416, y: 42 },
      draggable: true,
      selectable: true,
      focusable: true,
      connectable: true,
      data: { connectionAuthoringEnabled: true },
    });
    expect(projected.nodes.find((node) => node.data.resourceId === B)?.position).toEqual({
      x: 400,
      y: 0,
    });
  });

  it('moves each embedded Resource rigidly about the dragged Resource rather than turning it in place', async () => {
    // The containing Resource's centre is (1300, 1400) and the drawn positions are
    // relative to its top-left, so the lean is about (500, 500) here. The test
    // is the rigid motion itself rather than two magic coordinates: every
    // Resource's centre keeps its distance from that point and its bearing turns
    // by exactly the one angle, which is what "the embedding turns as one
    // piece" means and what a wrong origin or a stale centre would break.
    const { drawn: upright } = await draw();
    const leaning = await drawLeaning(CENTRE);
    const pivot = {
      x: CENTRE.center.x - CENTRE.parentAbsolute.x,
      y: CENTRE.center.y - CENTRE.parentAbsolute.y,
    };
    const centreOf = (node: ResourceFlowNode) => ({
      x: node.position.x + (node.width ?? 0) / 2 - pivot.x,
      y: node.position.y + (node.height ?? 0) / 2 - pivot.y,
    });
    for (const resourceId of [A, B]) {
      const before = centreOf(embedded(upright.nodes, resourceId));
      const after = centreOf(embedded(leaning.nodes, resourceId));
      expect(Math.hypot(after.x, after.y)).toBeCloseTo(Math.hypot(before.x, before.y), 9);
      const turned =
        ((Math.atan2(after.y, after.x) - Math.atan2(before.y, before.x)) * 180) / Math.PI;
      expect(turned).toBeCloseTo(CANVAS_RESOURCE_DRAG_TILT_DEGREES, 9);
      // And it really moved, so the two assertions above are not both trivially
      // true of a Resource left where it was.
      expect(embedded(leaning.nodes, resourceId).position).not.toEqual(
        embedded(upright.nodes, resourceId).position,
      );
    }
  });

  it('leaves the Edges to React Flow, which draws them from the positions that moved', async () => {
    // An endpoint is its node's `positionAbsolute` plus a handle offset measured
    // once, so a moved position carries the Edge with it. A transform here would
    // be a second opinion about where the same Edge is.
    const leaning = await drawLeaning(CENTRE);
    expect(leaning.edges[0]?.style).not.toHaveProperty('transform');
    expect(leaning.edges[0]?.style).not.toHaveProperty('transformOrigin');
  });

  it('turns each leaning Resource in place as well, which is the other half of the same motion', async () => {
    const leaning = await drawLeaning(CENTRE);
    expect(embedded(leaning.nodes, A).data.dragTilted).toBe(true);
  });

  it('leans nothing, and moves nothing, while no Resource is being dragged', async () => {
    const { drawn } = await draw();
    expect(embedded(drawn.nodes, A).data.dragTilted).toBe(false);
    expect(embedded(drawn.nodes, A).position).toEqual({ x: 16, y: 42 });
    expect(drawn.edges[0]?.style).not.toHaveProperty('transform');
  });

  it('draws a Resource beyond the containing bounds where it was authored, clipped rather than moved', async () => {
    // React Flow applies a numeric `extent` in `adoptUserNodes`, which is
    // rendering and not only dragging, so an extent narrower than the authored
    // placement silently redraws the Map. Clipping is what a Resource that no
    // longer fits gets; the containing bounds constrain gesture proposals
    // instead (`constrainEmbeddedPosition`).
    const { drawn } = await draw(false, 400, 400);
    const beyond = drawn.nodes.find((node) => node.data.resourceId === B);
    expect(beyond?.position).toEqual({ x: 416, y: 42 });
    expect(beyond?.extent).toBeUndefined();
    expect(beyond?.style?.clipPath).toBe('inset(-12px 292px -12px -12px)');
  });

  it('constrains a gesture proposal to the drawn region, not the containing box', () => {
    // Not `[0, width] x [0, height]`, which is the containing Resource's own box
    // rather than what it draws: the bands `SPACE_RESOURCE_EMBED_INSET` reserves
    // are its rail, border and footer, and a proposal accepted inside them is
    // clipped rather than drawn (below).
    const drawn = view({ width: 700, height: 500 });
    expect(constrainEmbeddedPosition({ x: 600, y: 120 }, drawn)).toEqual({ x: 600, y: 120 });
    expect(constrainEmbeddedPosition({ x: 900, y: 640 }, drawn)).toEqual({ x: 660, y: 372 });
    expect(constrainEmbeddedPosition({ x: -30, y: -8 }, drawn)).toEqual({ x: 16, y: 16 });
  });

  it('holds a proposal inside bounds an ancestor has narrowed', () => {
    // A nested embedding is clipped by every ancestor as well as by its own
    // containing Resource, and `SpaceCanvas` hands that intersection down as the
    // request's bounds. Clamped into the containing Resource's own region instead,
    // a proposal is accepted where the ancestor's clip then hides it — the same
    // defect as the corner case above, one level in.
    const narrowed = { left: 16, top: 42, right: 300, bottom: 200 };
    expect(constrainEmbeddedPosition({ x: 900, y: 640 }, narrowed)).toEqual({ x: 276, y: 176 });
  });

  it('leaves a proposal taken to the bottom-right corner drawn rather than clipped away', async () => {
    const { drawn, parent } = await draw(false, 700, 500);
    const node = embedded(drawn.nodes, B);
    const held = constrainEmbeddedPosition({ x: 900, y: 640 }, view(parent));
    // 260x146 of Resource, of which the sliver keeps 24 on each axis inside the
    // view: right 660 + 260 - 684, bottom 372 + 146 - 396. Clamped to the
    // containing box instead, both clips exceeded the Resource's own extent and the
    // committed Resource vanished from the embedded view altogether.
    expect(clipEmbeddedNode({ ...node, position: held }, view(parent)).style?.clipPath).toBe(
      'inset(-12px 236px 122px -12px)',
    );
  });

  it('leaves a proposal taken to the rail and border bands drawn rather than clipped away', async () => {
    const { drawn, parent } = await draw(false, 700, 500);
    const node = embedded(drawn.nodes, B);
    const held = constrainEmbeddedPosition({ x: -30, y: -8 }, view(parent));
    const slack = AUTHORING_HANDLE_DIAMETER / 2;
    expect(clipEmbeddedNode({ ...node, position: held }, view(parent)).style?.clipPath).toBe(
      `inset(-${slack}px -${slack}px -${slack}px -${slack}px)`,
    );
  });

  it('clips a partial Resource instead of removing it when the containing Resource gets smaller', async () => {
    const { drawn } = await draw(false, 560, 420);
    expect(drawn.nodes).toHaveLength(3);
    expect(drawn.nodes.find((node) => node.data.resourceId === B)?.style?.clipPath).toBe(
      'inset(-12px 132px -12px -12px)',
    );
  });

  it('turns an overflowing cut about the Resource so it leans with the window', async () => {
    // The inset lives on the React Flow node, which does not rotate; only
    // `.canvas-resource` does. An upright `inset(...)` therefore cuts a leaned
    // Resource on a vertical line while the window's SVG clip has already turned.
    // The overflowing edge must take the same in-place turn as the Resource.
    const projected = await projection();
    const first = projected.nodes[0];
    if (first === undefined) throw new Error('No fixture Resource');
    const containing = parent(first, 560, 420);
    const request = {
      parent: projectionParent(containing),
      projection: projected,
      offset: { x: 16, y: 42 },
      policy: 'authoring' as const,
      bounds: view(containing),
    };
    const upright = embedded(embeddedMap(request).nodes, B);
    const leaning = embedded(embeddedMap({ ...request, tilt: CENTRE }).nodes, B);
    const clipPath = leaning.style?.clipPath;
    if (clipPath === undefined) throw new Error('No clip-path');
    expect(clipPath).toMatch(/^polygon\(/);

    const width = upright.width ?? 0;
    const height = upright.height ?? 0;
    const unleaned = [
      { x: -12, y: -12 },
      { x: width - 132, y: -12 },
      { x: width - 132, y: height + 12 },
      { x: -12, y: height + 12 },
    ];
    const body = clipPath.slice('polygon('.length, -1);
    const leaned = body.split(',').map((pair) => {
      const parts = pair.trim().split(/\s+/);
      const x = parts[0];
      const y = parts[1];
      if (x === undefined || y === undefined) throw new Error(`Unpaired clip vertex: ${pair}`);
      return { x: Number.parseFloat(x), y: Number.parseFloat(y) };
    });
    expect(leaned).toHaveLength(4);
    const pivot = { x: width / 2, y: height / 2 };
    for (const [index, before] of unleaned.entries()) {
      const after = leaned[index];
      if (after === undefined) throw new Error(`Missing leaned clip vertex ${index}`);
      const from = { x: before.x - pivot.x, y: before.y - pivot.y };
      const to = { x: after.x - pivot.x, y: after.y - pivot.y };
      expect(Math.hypot(to.x, to.y)).toBeCloseTo(Math.hypot(from.x, from.y), 9);
      const turned = ((Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x)) * 180) / Math.PI;
      expect(turned).toBeCloseTo(CANVAS_RESOURCE_DRAG_TILT_DEGREES, 9);
    }
  });

  it('hands an Open Reference Resource its Map content and its Target to embed, at its authored placement', async () => {
    const { drawn } = await draw(true);
    expect(drawn.nodes.find((node) => node.data.resourceId === REFERENCE)).toMatchObject({
      width: 560,
      height: 420,
      data: {
        kind: 'reference',
        mapContent: { open: true },
        embeddable: [{ id: A, kind: 'markdown', title: 'A' }],
      },
    });
    // B sits at the target Map's authored 400 plus the embedding offset, and
    // the Open Reference Resource below it moves nothing: displacement is applied by the Edit
    // that opens a Resource, so it is already in the coordinates the target Space
    // stores (ADR 0084).
    expect(drawn.nodes.find((node) => node.data.resourceId === B)?.position).toEqual({
      x: 416,
      y: 42,
    });
  });

  it('remaps Edge endpoints while preserving the production handle declarations', async () => {
    const { drawn, projected } = await draw();
    expect(drawn.edges[0]).toMatchObject({
      source: embeddedNodeId(PARENT, A),
      target: embeddedNodeId(PARENT, B),
      selectable: true,
    });
    expect(drawn.nodes[0]?.handles).toEqual(projected.nodes[0]?.handles);
    expect(drawn.edges[0]?.sourceHandle).toBe(projected.edges[0]?.sourceHandle);
  });

  it('reads a placement id back into its parent and Resource', () => {
    expect(parseEmbeddedNodeId(embeddedNodeId(PARENT, A))).toEqual({
      parentId: PARENT,
      resourceId: A,
    });
    const nestedParent = embeddedNodeId(PARENT, B);
    expect(parseEmbeddedNodeId(embeddedNodeId(nestedParent, A))).toEqual({
      parentId: nestedParent,
      resourceId: A,
    });
    expect(parseEmbeddedNodeId(A)).toBeUndefined();
    expect(parseEmbeddedNodeId('embedded:not-a-resource')).toBeUndefined();
  });

  it('routes a pair of canvas node ids to one Space or refuses a cross-Space pair', () => {
    expect(canvasNodeConnection(A, B)).toEqual({ kind: 'host', from: A, to: B });
    expect(canvasNodeConnection(embeddedNodeId(PARENT, A), embeddedNodeId(PARENT, B))).toEqual({
      kind: 'embedded',
      parentId: PARENT,
      from: A,
      to: B,
    });
    expect(canvasNodeConnection(embeddedNodeId(PARENT, A), B)).toEqual({ kind: 'invalid' });
    expect(canvasNodeConnection(embeddedNodeId(PARENT, A), embeddedNodeId(A, B))).toEqual({
      kind: 'invalid',
    });
  });

  it('gives embedded nodes placement ids that are not Resource identities', async () => {
    const { drawn } = await draw();
    for (const node of drawn.nodes) {
      expect(uuidSchema.safeParse(node.id).success).toBe(false);
      expect(node.id).toBe(embeddedNodeId(PARENT, node.data.resourceId));
      expect(uuidSchema.safeParse(node.data.resourceId).success).toBe(true);
    }
    for (const edge of drawn.edges) {
      expect(uuidSchema.safeParse(edge.source).success).toBe(false);
      expect(uuidSchema.safeParse(edge.target).success).toBe(false);
    }
  });

  it('does not change a Resource flow-pixel size when the portal zooms', async () => {
    const projected = await projection();
    const first = projected.nodes[0];
    if (first === undefined) throw new Error('No fixture Resource');
    const source = projected.nodes.find((node) => node.data.resourceId === B);
    if (source === undefined) throw new Error('No fixture Resource B');
    const zoomed = embeddedMap({
      parent: parent(first),
      projection: projected,
      offset: { x: 16, y: 42 },
      zoom: 0.5,
      policy: 'authoring' as const,
    });
    const drawn = embedded(zoomed.nodes, B);
    expect(drawn.width).toBe(source.width);
    expect(drawn.height).toBe(source.height);
    expect(drawn.position).toEqual({ x: 400 * 0.5 + 16, y: 0 * 0.5 + 42 });
    expect(drawn.handles).toEqual(source.handles);
    expect(drawn.style).not.toHaveProperty('--embed-zoom');
    expect(drawn.style).toMatchObject({ transition: 'none' });
  });

  it('clips a zoomed Resource to the containing window so it cannot paint outside', async () => {
    const projected = await projection();
    const first = projected.nodes[0];
    if (first === undefined) throw new Error('No fixture Resource');
    const source = projected.nodes.find((node) => node.data.resourceId === B);
    if (source === undefined) throw new Error('No fixture Resource B');
    const containing = parent(first, 400, 400);
    const zoomed = embeddedMap({
      parent: containing,
      projection: projected,
      offset: { x: 16, y: 42 },
      zoom: 4,
      policy: 'authoring' as const,
    });
    const drawn = embedded(zoomed.nodes, B);
    // B is authored at 400,0. Framing multiplies the point, not the box, so the
    // Resource sits at 1616,42 at its Closed Size and is fully to the right of a
    // 400-wide window (right edge 384). The 1492px right inset is that overflow.
    expect(drawn.width).toBe(source.width);
    expect(drawn.height).toBe(source.height);
    expect(drawn.position).toEqual({ x: 1616, y: 42 });
    expect(drawn.style?.clipPath).toBe('inset(-12px 1492px -12px -12px)');
  });

  it('makes a Read embedding inert so the containing Space Resource remains the drag target', async () => {
    const projected = await projection();
    const first = projected.nodes[0];
    if (first === undefined) throw new Error('No fixture Resource');
    const containing = parent(first);
    const inert = embeddedMap({
      parent: containing,
      projection: projected,
      offset: { x: 16, y: 42 },
      policy: 'inert' as const,
    });
    expect(inert.nodes[0]).toMatchObject({
      draggable: false,
      selectable: false,
      focusable: false,
      connectable: false,
      className: 'rf-resource-node nopan nowheel nodrag',
      data: { connectionAuthoringEnabled: false },
    });
    expect(inert.nodes[0]?.style?.pointerEvents).toBe('none');
  });

  // An embedded Edge is a copy of an Edge of another Space's Map — a Space never
  // embeds itself (ADR 0068) — so it must never read as an Edge of the Map on the
  // canvas, whose endpoints are Resource ids rather than placement ids.
  it('keeps the domain Edge subject when a drawing rekeys its endpoints', async () => {
    const { drawn, projected } = await draw();
    expect(projected.edges.length).toBeGreaterThan(0);
    for (const edge of projected.edges) expect(edgeSelectionOf(edge)).not.toBeNull();
    expect(drawn.edges).toHaveLength(projected.edges.length);
    expect(drawn.edges.map(edgeSelectionOf)).toEqual(projected.edges.map(edgeSelectionOf));
    expect(drawn.edges[0]).toMatchObject({ selectable: true, focusable: true, deletable: true });
  });

  // An unregistered type falls back to React Flow's default curve (its error 011)
  // and loses the lane offset, end trim and anchor attachment the routed Edge draws.
  it('registers every Edge type it mints in the canvas table, drawn by the same Edge component', async () => {
    const { drawn } = await draw();
    const canvasEdge = () => null;
    const table = withEmbeddedEdgeTypes({ [ROUTED_EDGE_TYPE]: canvasEdge });
    expect(table[ROUTED_EDGE_TYPE]).toBe(canvasEdge);
    for (const edge of drawn.edges) expect(table[edge.type ?? '']).toBe(canvasEdge);
  });

  it('gives two embeddings of the same Space distinct node and Edge identities', async () => {
    const { drawn, projected, parent } = await draw();
    const second = embeddedMap({
      parent: { ...parent, id: id(8) },
      projection: projected,
      offset: { x: 16, y: 42 },
      policy: 'authoring' as const,
    });
    expect(new Set([...drawn.nodes, ...second.nodes].map((node) => node.id)).size).toBe(6);
    expect(new Set([...drawn.edges, ...second.edges].map((edge) => edge.id)).size).toBe(2);
  });
});
