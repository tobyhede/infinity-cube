import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { uuidSchema, type MapId, type SpaceSnapshot, type UUID } from '@project/core';
import { MemorySpaceBackend, openSpaceSession } from '@project/persistence';
import type { ResourceFlowNode } from '@project/react-flow-adapter';
import { composeApp } from '../src/compose-app';
import {
  connectChoices,
  dropTarget,
  newResourceDrop,
  type ConnectionGesture,
  type DropTarget,
  type EdgeCaretTarget,
  type ElementDropTarget,
} from '../src/edge-authoring';

import { RESOURCE_SIZE } from '../src/resource';
import { mintingIds } from './minting';
import { node } from './render-adapter-fixtures';
import { CANVAS } from '../src/space-authoring';
import { textAsset } from './markdown-texts';

/**
 * Edge Authoring through its own interface: the one draft, what cancels it, what
 * a refusal leaves standing, and where focus is owed afterwards.
 *
 * Deliberately not a test of Graph rules — those belong to Space Authoring, and
 * `space-authoring-operations.test.ts` owns them. What is asserted here is that
 * this module asks the right question at the right moment and keeps nothing of
 * its own that the Space already answers.
 */

const SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const RESOURCE_A = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const RESOURCE_B = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const RESOURCE_C = uuidSchema.parse('00000000-0000-4000-8000-000000000007');
const GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const OTHER_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000021');
const OTHER_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000022');
const THIRD_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000006');
const MINTED = uuidSchema.parse('00000000-0000-4000-8000-000000000031');
const UNKNOWN_GRAPH = uuidSchema.parse('00000000-0000-4000-8000-000000000098');

const EDGE = { from: RESOURCE_A, to: RESOURCE_B } as const;
/** The Graph and Edge an Edge operation is named by, which travel together. */
const SUBJECT = { graphId: GRAPH_ID, edge: EDGE } as const;

const PROJECTED: ResourceFlowNode[] = [
  node(RESOURCE_A, 10, 20),
  node(RESOURCE_B, 300, 40),
  node(RESOURCE_C, 600, 40),
];

const automaticSnapshot: SpaceSnapshot = {
  id: SPACE_ID,
  document: { version: 1, title: 'Space' },
  resources: [
    {
      id: RESOURCE_A,
      document: { title: 'A', kind: 'markdown', content: { url: textAsset('A') } },
    },
    {
      id: RESOURCE_B,
      document: { title: 'B', kind: 'markdown', content: { url: textAsset('B') } },
    },
    {
      id: RESOURCE_C,
      document: { title: 'C', kind: 'markdown', content: { url: textAsset('C') } },
    },
  ],
};

/** One Map holding all three Resources, with two Graphs over them. */
const positionedSnapshot: SpaceSnapshot = {
  ...automaticSnapshot,
  document: {
    ...automaticSnapshot.document,
    maps: [
      {
        id: MAP_ID,
        title: 'Map 1',
        kind: 'positioned',
        positions: {
          [RESOURCE_A]: { x: 10, y: 20 },
          [RESOURCE_B]: { x: 300, y: 40 },
          [RESOURCE_C]: { x: 600, y: 40 },
        },
        graphs: [
          { id: GRAPH_ID, title: 'Main', edges: [EDGE] },
          { id: OTHER_GRAPH_ID, title: 'Aside', edges: [] },
        ],
      },
      {
        id: OTHER_MAP_ID,
        title: 'Map 2',
        kind: 'positioned',
        positions: { [RESOURCE_C]: { x: 0, y: 0 } },
        graphs: [{ id: THIRD_GRAPH_ID, title: 'Third', edges: [] }],
      },
    ],
    defaultMap: MAP_ID,
  },
};

function open(
  snapshot: SpaceSnapshot = positionedSnapshot,
  mapId: MapId = MAP_ID,
  newId: () => UUID = mintingIds(MINTED),
) {
  const loaded = { snapshot, revision: 0n, exportedRevision: null };
  const session = openSpaceSession(MemorySpaceBackend.asMeta(loaded), loaded);
  const { navigation, authoring, adapter, continuation, edgeAuthoring, deleteConfirmation } =
    composeApp({ spaceSession: session, selection: mapId, newId });
  adapter.getState().syncProjection(PROJECTED, []);
  return {
    session,
    navigation,
    authoring,
    adapter,
    continuation,
    deleteConfirmation,
    edges: edgeAuthoring,
  };
}

const graphsOf = (snapshot: SpaceSnapshot) =>
  (snapshot.document.maps ?? []).flatMap((m) => m.graphs);

describe('the one Edge interaction draft', () => {
  it('holds at most one draft, whichever kind starts next', () => {
    const { edges } = open();

    edges.beginPointerConnect(RESOURCE_A);
    expect(edges.getState().draft).toEqual({ kind: 'pointer-connect', from: RESOURCE_A });

    edges.beginTitleEdit(SUBJECT);
    expect(edges.getState().draft).toEqual({ kind: 'title', graphId: GRAPH_ID, edge: EDGE });

    edges.beginPointerConnect(RESOURCE_B);
    expect(edges.getState().draft).toEqual({ kind: 'pointer-connect', from: RESOURCE_B });
  });

  it('cancels the draft and asks for focus back at the Resource the author was on', () => {
    const { edges, continuation } = open();
    edges.beginPointerConnect(RESOURCE_A);

    edges.cancelDraft();

    expect(edges.getState().draft).toBeNull();
    expect(continuation.getState().pending).toEqual({
      target: { kind: 'resource', resourceId: RESOURCE_A },
      select: false,
      then: 'focus',
    });
    // Spent once, by whichever adapter can reach it: this module publishes the
    // request and never clears it.
    continuation.take();
    expect(continuation.getState().pending).toBeNull();
  });

  /** The Title field returns focus itself; a continuation would then steal it. */
  it('cancels a Title draft without asking for focus anywhere', () => {
    const { edges, continuation } = open();
    edges.beginTitleEdit(SUBJECT);

    edges.cancelDraft();

    expect(edges.getState().draft).toBeNull();
    expect(continuation.getState().pending).toBeNull();
  });
});

/**
 * A refusal is not a cancellation. The draft and its refusal stand together so
 * the author can correct what they aimed at, rather than being returned to the
 * start of the gesture with a sentence and nothing to act on.
 */
describe('writing an Edge Title', () => {
  it('selects the Edge it begins on, because the draft stands only while it is selected', () => {
    const { edges, adapter } = open();

    edges.beginTitleEdit(SUBJECT);

    expect(adapter.getState().selection).toEqual({ kind: 'edge', ...SUBJECT });
    expect(edges.getState().draft).toEqual({ kind: 'title', ...SUBJECT });
  });

  it('titles the Edge in place and settles the draft', () => {
    const { edges, session } = open();
    edges.beginTitleEdit(SUBJECT);

    expect(edges.completeTitle('  depends on ')).toBeNull();

    expect(edges.getState().draft).toBeNull();
    expect(graphsOf(session.getState().working)[0]?.edges).toEqual([
      { ...EDGE, title: 'depends on' },
    ]);
  });

  /**
   * A refusal is not a cancellation. The draft and its refusal stand together so
   * the field stays open with its reason, rather than closing on a sentence the
   * author has nothing left to act on.
   */
  it('keeps the draft on a refused Title and retains the refusal for its Edge', () => {
    const { edges, session } = open();
    const before = session.getState().working;
    edges.beginTitleEdit(SUBJECT);

    expect(edges.completeTitle('two\nlines')).toEqual({ code: 'edge-title-one-line' });

    expect(session.getState().working).toBe(before);
    expect(edges.getState().draft).toEqual({ kind: 'title', ...SUBJECT });
    expect(edges.getState().refusal).toEqual({
      kind: 'command',
      ...SUBJECT,
      refusal: { code: 'edge-title-one-line' },
    });
  });

  it('clears the refusal when the next draft begins', () => {
    const { edges } = open();
    edges.beginTitleEdit(SUBJECT);
    edges.completeTitle('two\nlines');

    edges.beginPointerConnect(RESOURCE_A);

    expect(edges.getState().refusal).toBeNull();
  });

  it('completes nothing when no Title is being written', () => {
    const { edges, session } = open();
    const before = session.getState().working;

    expect(edges.completeTitle('depends on')).toBeNull();

    expect(session.getState().working).toBe(before);
  });

  it('hides and shows a Title, selecting the Edge it acts on', () => {
    const { edges, session, adapter } = open();
    edges.beginTitleEdit(SUBJECT);
    edges.completeTitle('depends on');
    adapter.getState().clearSelection();

    expect(edges.setTitleHidden(SUBJECT, true)).toBe(true);
    expect(adapter.getState().selection).toEqual({ kind: 'edge', ...SUBJECT });
    expect(graphsOf(session.getState().working)[0]?.edges).toEqual([
      { ...EDGE, title: 'depends on', titleHidden: true },
    ]);

    expect(edges.setTitleHidden(SUBJECT, false)).toBe(true);
    expect(graphsOf(session.getState().working)[0]?.edges).toEqual([
      { ...EDGE, title: 'depends on' },
    ]);
  });

  it('retains a refused hide for the Edge that was asked', () => {
    const { edges } = open();

    expect(edges.setTitleHidden(SUBJECT, true)).toBe(false);

    expect(edges.getState().refusal).toEqual({
      kind: 'command',
      ...SUBJECT,
      refusal: { code: 'edge-title-required' },
    });
  });
});

describe('asking before Edges are deleted', () => {
  const ASIDE = { from: RESOURCE_B, to: RESOURCE_C } as const;
  const ASIDE_SUBJECT = { graphId: GRAPH_ID, edge: ASIDE } as const;
  /** The Main Graph holding two Edges, the second titled. */
  const twoEdges: SpaceSnapshot = {
    ...positionedSnapshot,
    document: {
      ...positionedSnapshot.document,
      maps: (positionedSnapshot.document.maps ?? []).map((m) =>
        m.id === MAP_ID
          ? {
              ...m,
              graphs: m.graphs.map((graph) =>
                graph.id === GRAPH_ID
                  ? { ...graph, edges: [EDGE, { ...ASIDE, title: 'Leads to' }] }
                  : graph,
              ),
            }
          : m,
      ),
    },
  };
  /** Records where the confirmation would put the caret, resolving nothing. */
  const recording = () => {
    const asked: EdgeCaretTarget[] = [];
    return {
      asked,
      elementOf: (target: EdgeCaretTarget) => {
        asked.push(target);
        return null;
      },
    };
  };

  it('asks about one Edge by its endpoints, deleting nothing and keeping the selection', () => {
    const { edges, session, adapter, deleteConfirmation } = open(twoEdges);
    adapter.getState().selectEdge(SUBJECT);
    const before = session.getState().working;

    edges.askToDelete([SUBJECT], recording().elementOf);

    expect(deleteConfirmation.getState().pending).toMatchObject({
      subject: { kind: 'edge', name: 'Edge A → B' },
      from: null,
      description: 'Deletes this Edge from its Graph.',
    });
    expect(session.getState().working).toBe(before);
    expect(adapter.getState().selection).toEqual({ kind: 'edge', ...SUBJECT });
  });

  it('keeps the selected subject while the question is open', async () => {
    const { edges, adapter, session, deleteConfirmation } = open(twoEdges);
    adapter.getState().selectEdge(SUBJECT);
    edges.askToDeleteSelected(recording().elementOf);
    adapter.getState().selectEdge(ASIDE_SUBJECT);
    deleteConfirmation.confirm();
    await Promise.resolve();
    expect(graphsOf(session.getState().working)[0]?.edges).toEqual([
      { ...ASIDE, title: 'Leads to' },
    ]);
  });

  it('deletes nothing and sends the caret to the canvas when the drawing changes Map', async () => {
    const { edges, navigation, session, deleteConfirmation } = open(twoEdges);
    const caret = recording();
    edges.askToDelete([SUBJECT], caret.elementOf);
    const fallback = deleteConfirmation.getState().pending?.focusFallback;
    navigation.selectMap(OTHER_MAP_ID);
    const before = session.getState().working;
    deleteConfirmation.confirm();
    await Promise.resolve();
    expect(session.getState().working).toBe(before);
    fallback?.();
    expect(caret.asked).toEqual([{ kind: 'canvas' }]);
  });

  it('names a titled Edge by its Title', () => {
    const { edges, deleteConfirmation } = open(twoEdges);
    edges.askToDelete([ASIDE_SUBJECT], recording().elementOf);
    expect(deleteConfirmation.getState().pending?.subject).toEqual({
      kind: 'edge',
      name: 'Edge Leads to',
    });
  });

  it('asks once for several Edges, counting them', () => {
    const { edges, deleteConfirmation } = open(twoEdges);
    edges.askToDelete([SUBJECT, ASIDE_SUBJECT], recording().elementOf);
    expect(deleteConfirmation.getState().pending).toMatchObject({
      subject: { kind: 'edges', name: '2 Edges' },
      from: null,
      description: 'Deletes these Edges from their Graph.',
    });
  });

  it('asks nothing for no Edges', () => {
    const { edges, deleteConfirmation } = open(twoEdges);
    edges.askToDelete([], recording().elementOf);
    expect(deleteConfirmation.getState().pending).toBeNull();
  });

  it('deletes every Edge asked about on Delete, and leaves them all on Cancel', async () => {
    const cancelled = open(twoEdges);
    cancelled.edges.askToDelete([SUBJECT, ASIDE_SUBJECT], recording().elementOf);
    cancelled.deleteConfirmation.cancel();
    expect(graphsOf(cancelled.session.getState().working)[0]?.edges).toHaveLength(2);

    const confirmed = open(twoEdges);
    confirmed.edges.askToDelete([SUBJECT, ASIDE_SUBJECT], recording().elementOf);
    confirmed.deleteConfirmation.confirm();
    await Promise.resolve();
    expect(graphsOf(confirmed.session.getState().working)[0]?.edges).toEqual([]);
  });

  it('returns the caret to the Edge while it stands, and to its source once deleted', async () => {
    const { edges, deleteConfirmation } = open(twoEdges);
    const caret = recording();
    edges.askToDelete([SUBJECT], caret.elementOf);
    const fallback = deleteConfirmation.getState().pending?.focusFallback;

    fallback?.();
    deleteConfirmation.confirm();
    await Promise.resolve();
    fallback?.();

    expect(caret.asked).toEqual([
      { kind: 'edge', ...SUBJECT },
      { kind: 'resource', resourceId: RESOURCE_A },
    ]);
  });
});

describe('deleting an Edge', () => {
  it('removes it from its Graph and asks for focus at the source Resource', () => {
    const { edges, session, continuation } = open();

    expect(edges.deleteEdge(SUBJECT)).toBe(true);

    expect(graphsOf(session.getState().working)[0]?.edges).toEqual([]);
    expect(continuation.getState().pending).toEqual({
      target: { kind: 'resource', resourceId: RESOURCE_A },
      select: false,
      then: 'focus',
    });
  });

  it("keeps the Edge and retains the refusal on its toolbar's channel", () => {
    const { edges, session } = open();
    const before = session.getState().working;

    expect(edges.deleteEdge({ graphId: UNKNOWN_GRAPH, edge: EDGE })).toBe(false);

    expect(session.getState().working).toBe(before);
    // The toolbar's own channel, not the canvas announcement: the Edge survives
    // its refusal, so the toolbar that asked is still on screen.
    expect(edges.getState().refusal).toEqual({
      kind: 'command',
      graphId: UNKNOWN_GRAPH,
      edge: EDGE,
      refusal: { code: 'graph-not-owned' },
    });
  });

  /**
   * A refused command is about the Edge that was selected when it was made, and
   * the toolbar that carries it is revealed by the *current* selection.
   */
  it('drops a retained command refusal when the selection moves to another Edge', () => {
    const { edges, adapter } = open();
    edges.deleteEdge({ graphId: UNKNOWN_GRAPH, edge: EDGE });
    expect(edges.getState().refusal).not.toBeNull();

    adapter
      .getState()
      .selectEdge({ graphId: GRAPH_ID, edge: { from: RESOURCE_B, to: RESOURCE_C } });

    expect(edges.getState().refusal).toBeNull();
  });
});

/**
 * Invalidation, and only invalidation. A draft is cancelled by what changes what
 * it is *about*; an unrelated completed Edit leaves it standing.
 */
describe('draft invalidation', () => {
  it('cancels the draft when the selected Map changes', () => {
    const { edges, navigation } = open();
    edges.beginPointerConnect(RESOURCE_A);

    navigation.selectMap(OTHER_MAP_ID);

    expect(edges.getState().draft).toBeNull();
  });

  it('cancels the draft when the Active Graph changes', () => {
    const { edges, navigation } = open();
    edges.beginTitleEdit(SUBJECT);

    navigation.activateGraph(OTHER_GRAPH_ID);

    expect(edges.getState().draft).toBeNull();
  });

  it('cancels the draft when the Edge it is about disappears', () => {
    const { edges, authoring } = open();
    edges.beginTitleEdit(SUBJECT);

    authoring.complete(CANVAS, { kind: 'deleted-edge', graphId: GRAPH_ID, edge: EDGE });

    expect(edges.getState().draft).toBeNull();
  });

  it('cancels the draft when a replacement Space is opened over it', async () => {
    const stored: SpaceSnapshot = {
      ...positionedSnapshot,
      document: { ...positionedSnapshot.document, title: 'Stored' },
    };
    const loaded = { snapshot: positionedSnapshot, revision: 0n, exportedRevision: null };
    const backend = MemorySpaceBackend.asMeta({
      snapshot: stored,
      revision: 1n,
      exportedRevision: null,
    });
    const session = openSpaceSession(backend, loaded);
    const { authoring, edgeAuthoring: edges } = composeApp({
      spaceSession: session,
      selection: MAP_ID,
    });
    edges.beginTitleEdit(SUBJECT);
    // Force the conflict the accept resolves.
    authoring.complete(CANVAS, { kind: 'deleted-edge', graphId: GRAPH_ID, edge: EDGE });
    await vi.waitFor(() => expect(session.getState().persistence.kind).toBe('conflicted'));

    expect(authoring.acceptStoredSpace()).toBeNull();

    expect(edges.getState().draft).toBeNull();
  });

  /**
   * Presenting withdraws Edge authoring, so a draft made before it cannot
   * survive into it. Left standing, a pointer draft can author an Edge the
   * canvas is no longer offering — and an Edge editor hidden behind it reopens
   * when the author returns.
   */
  it('cancels the draft when presenting withdraws Edge authoring', () => {
    const { edges, navigation } = open();
    edges.beginPointerConnect(RESOURCE_A);

    navigation.present();

    expect(navigation.getState().mode).toBe('presenting');
    expect(edges.getState().draft).toBeNull();
  });

  /**
   * A refusal names Resources and Graphs of the Space it was made against, so the
   * context that invalidates a draft invalidates the sentence too — and a
   * *pointer* refusal has no draft left to be cancelled with it. Accepting the
   * stored Space is the hard case: it cancels all target-bound transients, and
   * a sentence naming the replaced Space is one.
   */
  it.each([
    [
      'the Active Graph changes',
      ({ navigation }: ReturnType<typeof open>) => navigation.activateGraph(OTHER_GRAPH_ID),
    ],
    [
      'the Map changes',
      ({ navigation }: ReturnType<typeof open>) => navigation.selectMap(OTHER_MAP_ID),
    ],
  ])('clears a refusal left by a finished gesture when %s', (_name, change) => {
    const opened = open();
    opened.edges.beginPointerConnect(RESOURCE_A);
    opened.edges.connect(RESOURCE_A, RESOURCE_B, null);
    opened.edges.endPointerDrag();
    expect(opened.edges.getState().refusal).not.toBeNull();

    change(opened);

    expect(opened.edges.getState().refusal).toBeNull();
  });

  it('leaves the draft standing through an unrelated completed Edit', () => {
    const { edges, authoring } = open();
    edges.beginTitleEdit(SUBJECT);

    authoring.complete(CANVAS, {
      kind: 'renamed-graph',
      graphId: OTHER_GRAPH_ID,
      title: 'Renamed',
    });

    expect(edges.getState().draft).toEqual({ kind: 'title', graphId: GRAPH_ID, edge: EDGE });
  });

  /** The Title draft stands on the Selected Edge, so clearing the selection ends it too. */
  it('cancels a Title draft when the selection is cleared', () => {
    const { edges, adapter } = open();
    edges.beginTitleEdit(SUBJECT);

    adapter.getState().clearSelection();

    expect(edges.getState().draft).toBeNull();
  });

  it('cancels the draft when the canvas selects a different Edge', () => {
    const { edges, adapter } = open();
    edges.beginTitleEdit(SUBJECT);

    adapter.getState().selectEdge({ graphId: OTHER_GRAPH_ID, edge: EDGE });

    expect(edges.getState().draft).toBeNull();
  });

  /**
   * CONTEXT.md's **Selected Edge**: an Edge outside the Active Graph "cannot
   * remain selected". Activating another Graph is not an Edit and moves no Edge,
   * but the selection is what the Edge's own toolbar draws from — so leaving it
   * would keep Delete live on an Edge the canvas has stopped offering.
   */
  it('drops a selected Edge the Active Graph has left behind', () => {
    const { edges, adapter, navigation } = open();
    adapter.getState().selectEdge(SUBJECT);
    expect(edges.getState().draft).toBeNull();

    navigation.activateGraph(OTHER_GRAPH_ID);

    expect(adapter.getState().selection).toEqual({ kind: 'none' });
  });

  it('keeps a selected Edge whose Graph is still the Active one', () => {
    const { adapter, authoring } = open();
    adapter.getState().selectEdge(SUBJECT);

    authoring.complete(CANVAS, {
      kind: 'renamed-graph',
      graphId: OTHER_GRAPH_ID,
      title: 'Renamed',
    });

    expect(adapter.getState().selection).toEqual({
      kind: 'edge',
      graphId: GRAPH_ID,
      edge: EDGE,
    });
  });

  it('cancels a pointer connection when the canvas selects another Resource', () => {
    const { edges, adapter } = open();
    edges.beginPointerConnect(RESOURCE_A);

    adapter.getState().selectResource(RESOURCE_B);

    expect(edges.getState().draft).toBeNull();
  });

  /**
   * React Flow clears the Resource selection as a connection drag begins, so a
   * pointer draft that treated `none` as "the author moved on" would end on its
   * own first frame.
   */
  it('survives the selection React Flow clears when a pointer drag begins', () => {
    const { edges, adapter } = open();
    adapter.getState().selectResource(RESOURCE_A);
    edges.beginPointerConnect(RESOURCE_A);

    adapter.getState().clearSelection();

    expect(edges.getState().draft).toEqual({ kind: 'pointer-connect', from: RESOURCE_A });
  });
});

describe('completing a pointer connection', () => {
  it('names only the new Resource after an Alt create-and-connect drag ends', () => {
    const { edges, continuation, session } = open();
    edges.beginPointerConnect(RESOURCE_A);
    edges.createConnectedResource(RESOURCE_A, { x: 800, y: 500 }, PROJECTED);
    expect(continuation.getState().pending).toBeNull();
    edges.endPointerDrag();
    const created = session.getState().working.resources.find((resource) => resource.id === MINTED);
    expect(created).toBeDefined();
    expect(continuation.getState().pending).toEqual({
      target: { kind: 'resource', resourceId: MINTED },
      select: true,
      then: 'rename',
    });
  });

  it('authors the Edge and continues at the Resource it reached', () => {
    const { edges, session, continuation } = open();
    edges.beginPointerConnect(RESOURCE_B);

    edges.connect(RESOURCE_B, RESOURCE_C, PROJECTED);

    expect(graphsOf(session.getState().working)[0]?.edges).toEqual([
      EDGE,
      { from: RESOURCE_B, to: RESOURCE_C },
    ]);
    // Held until the drag ends, and published as one continuation then: the
    // Resource is selected and there is nothing to do there, which is why `select`
    // and `then` are separate axes.
    expect(continuation.getState().pending).toBeNull();
    edges.endPointerDrag();
    expect(continuation.getState().pending).toEqual({
      target: { kind: 'resource', resourceId: RESOURCE_C },
      select: true,
      then: 'nothing',
    });
  });

  it('reports the refusal and continues at nobody when Authoring declines', () => {
    const { edges, session, continuation } = open();
    const before = session.getState().working;
    edges.beginPointerConnect(RESOURCE_A);

    edges.connect(RESOURCE_A, RESOURCE_B, PROJECTED);

    expect(session.getState().working).toBe(before);
    // The canvas announcement channel: this gesture's drag is over by the time
    // anything renders the refusal, so no surface of its own is left.
    expect(edges.getState().refusal).toEqual({
      kind: 'gesture',
      refusal: { code: 'edge-already-exists' },
    });
    edges.endPointerDrag();
    expect(continuation.getState().pending).toBeNull();
  });

  /**
   * A refusal describes the proposal that produced it, so the next completed
   * connection is the end of it. Leaving it up would put a sentence about an
   * Edge that was declined beside one the Space has just gained.
   */
  it('clears a previous refusal when the next connection completes', () => {
    const { edges } = open();
    edges.beginPointerConnect(RESOURCE_A);
    edges.connect(RESOURCE_A, RESOURCE_B, null);
    expect(edges.getState().refusal).not.toBeNull();

    edges.connect(RESOURCE_A, RESOURCE_C, null);

    expect(edges.getState().refusal).toBeNull();
  });

  it('ends the pointer draft with the drag, whatever it produced', () => {
    const { edges } = open();
    edges.beginPointerConnect(RESOURCE_B);

    edges.endPointerDrag();

    expect(edges.getState().draft).toBeNull();
  });

  /**
   * A refusal normally retains its draft so the author can correct the proposal.
   * A finished drag is the exception: the gesture is over, there is no surface
   * left to correct, and the sentence is the whole of what the author is told —
   * so the draft goes and the message stays.
   */
  it('keeps a refusal a connection produced after the drag ends', () => {
    const { edges } = open();
    edges.beginPointerConnect(RESOURCE_A);
    // A→B already exists in this Graph, a rule Space Authoring owns.
    edges.connect(RESOURCE_A, RESOURCE_B, null);
    expect(edges.getState().refusal).not.toBeNull();

    edges.endPointerDrag();

    expect(edges.getState().draft).toBeNull();
    expect(edges.getState().refusal).not.toBeNull();
  });
});

describe('what the Connect list offers', () => {
  const placed = [{ id: RESOURCE_A }, { id: RESOURCE_B }, { id: RESOURCE_C }];

  it('offers every placed Resource bar the source, asking each the pointer rule', () => {
    const { edges } = open();

    expect(connectChoices(RESOURCE_A, placed, edges.eligibility)).toEqual({
      // A→B is already in the Active Graph: kept, with its reason.
      resources: [
        { resource: { id: RESOURCE_B }, refusal: { code: 'edge-already-exists' } },
        { resource: { id: RESOURCE_C }, refusal: null },
      ],
      newResource: null,
    });
  });

  it('refuses every row, New Resource included, from a source the Map does not place', () => {
    const { edges } = open(positionedSnapshot, OTHER_MAP_ID);

    const choices = connectChoices(RESOURCE_A, placed, edges.eligibility);

    expect(choices.newResource).toEqual({ code: 'edge-resource-outside-map' });
    for (const { refusal } of choices.resources) {
      expect(refusal).toEqual({ code: 'edge-resource-outside-map' });
    }
  });

  it('answers the same eligibility a drag asks, row for row', () => {
    const { edges } = open();
    const ids = fc.constantFrom(RESOURCE_A, RESOURCE_B, RESOURCE_C);
    fc.assert(
      fc.property(ids, (from) => {
        const choices = connectChoices(from, placed, edges.eligibility);
        expect(choices.resources.map(({ resource }) => resource.id)).not.toContain(from);
        for (const { resource, refusal } of choices.resources) {
          expect(refusal === null).toBe(edges.accepts({ kind: 'connect', from, to: resource.id }));
        }
        expect(choices.newResource === null).toBe(
          edges.accepts({ kind: 'create-and-connect', from }),
        );
      }),
    );
  });
});

describe('connecting from the Connect list', () => {
  it('draws the Edge in the Active Graph and continues at it, selected and focused', () => {
    const { edges, session, continuation } = open();

    expect(
      edges.connectTo(RESOURCE_B, { kind: 'resource', resourceId: RESOURCE_C }, PROJECTED),
    ).toEqual({ kind: 'completed', resourceId: RESOURCE_C });

    expect(graphsOf(session.getState().working)[0]?.edges).toEqual([
      EDGE,
      { from: RESOURCE_B, to: RESOURCE_C },
    ]);
    expect(continuation.getState().pending).toEqual({
      target: { kind: 'edge', graphId: GRAPH_ID, edge: { from: RESOURCE_B, to: RESOURCE_C } },
      select: true,
      then: 'focus',
    });
  });

  it('answers a refusal to the list that asked, and leaves nothing on the canvas', () => {
    const { edges, session, continuation } = open();
    const before = session.getState().working;

    expect(
      edges.connectTo(RESOURCE_A, { kind: 'resource', resourceId: RESOURCE_B }, PROJECTED),
    ).toEqual({ kind: 'refused', refusal: { code: 'edge-already-exists' } });

    expect(session.getState().working).toBe(before);
    expect(continuation.getState().pending).toBeNull();
    // The list owns the sentence; the canvas announcement is a finished drag's.
    expect(edges.getState().refusal).toBeNull();
  });

  it('authors a Markdown Resource beside the source and continues at the Edge to it', () => {
    const { edges, session, continuation } = open();

    expect(edges.connectTo(RESOURCE_A, { kind: 'new-resource' }, PROJECTED)).toEqual({
      kind: 'completed',
      resourceId: MINTED,
    });

    const working = session.getState().working;
    expect(working.resources.find((resource) => resource.id === MINTED)?.document.kind).toBe(
      'markdown',
    );
    expect(graphsOf(working)[0]?.edges).toEqual([EDGE, { from: RESOURCE_A, to: MINTED }]);
    // Right of the source, past its collapsed width and half as much again,
    // top edges level.
    expect(working.document.maps?.[0]?.positions[MINTED]).toEqual({
      x: 10 + RESOURCE_SIZE.width * 1.5,
      y: 20,
    });
    expect(continuation.getState().pending).toEqual({
      target: { kind: 'edge', graphId: GRAPH_ID, edge: { from: RESOURCE_A, to: MINTED } },
      select: true,
      then: 'focus',
    });
  });

  it('places the new Resource past an Open source, where its Close reclaims the width alone', () => {
    const openSource: SpaceSnapshot = {
      ...positionedSnapshot,
      document: {
        ...positionedSnapshot.document,
        maps: (positionedSnapshot.document.maps ?? []).map((m) =>
          m.id === MAP_ID
            ? {
                ...m,
                positions: {
                  ...m.positions,
                  [RESOURCE_A]: {
                    x: 10,
                    y: 20,
                    content: { open: true },
                    size: { width: 560, height: 420 },
                  },
                },
              }
            : m,
        ),
      },
    };
    const { edges, session } = open(openSource);

    edges.connectTo(RESOURCE_A, { kind: 'new-resource' }, PROJECTED);

    expect(session.getState().working.document.maps?.[0]?.positions[MINTED]).toEqual({
      x: 10 + 560 + RESOURCE_SIZE.width / 2,
      y: 20,
    });
  });

  it('draws into whichever Graph is Active and continues at the Edge there', () => {
    const { edges, session, navigation, continuation } = open();
    navigation.activateGraph(OTHER_GRAPH_ID);

    edges.connectTo(RESOURCE_A, { kind: 'resource', resourceId: RESOURCE_B }, PROJECTED);

    expect(graphsOf(session.getState().working)[1]?.edges).toEqual([EDGE]);
    expect(continuation.getState().pending?.target).toEqual({
      kind: 'edge',
      graphId: OTHER_GRAPH_ID,
      edge: EDGE,
    });
  });
});

/**
 * The empty-drop rule: five facts in, one Resource or none out.
 *
 * A table rather than a browser test because nothing here touches the DOM — the
 * `over` classification is the DOM's answer *arriving*, and how each supplier
 * reaches it is the browser's business.
 */
describe('the Option/Alt empty drop', () => {
  const dragging = (over: DropTarget, modifierHeld: boolean): ConnectionGesture => ({
    kind: 'dragging',
    sourceId: RESOURCE_A,
    point: { x: 400, y: 300 },
    over,
    modifierHeld,
  });

  it('authors a Resource centred on the drop point', () => {
    expect(newResourceDrop(dragging('empty-canvas', true), () => true)).toEqual({
      sourceId: RESOURCE_A,
      position: { x: 400 - RESOURCE_SIZE.width / 2, y: 300 - RESOURCE_SIZE.height / 2 },
    });
  });

  it.each([
    ['an idle gesture', { kind: 'idle' } satisfies ConnectionGesture, true],
    ['a connection target in range', dragging('connection-target', true), true],
    ['a release over a Resource', dragging('resource', true), true],
    ['a release off the canvas', dragging('off-canvas', true), true],
    ['the modifier not held', dragging('empty-canvas', false), true],
    ['a source Authoring refuses', dragging('empty-canvas', true), false],
  ])('authors nothing for %s', (_name, gesture, accepts) => {
    expect(newResourceDrop(gesture, () => accepts)).toBeNull();
  });

  it('never authors a Resource unless every fact agrees', () => {
    const anyTarget = fc.constantFrom<DropTarget>(
      'connection-target',
      'resource',
      'empty-canvas',
      'off-canvas',
    );
    fc.assert(
      fc.property(
        anyTarget,
        fc.boolean(),
        fc.boolean(),
        fc.integer({ min: -5000, max: 5000 }),
        fc.integer({ min: -5000, max: 5000 }),
        (over, modifierHeld, accepts, x, y) => {
          const drop = newResourceDrop(
            { kind: 'dragging', sourceId: RESOURCE_A, point: { x, y }, over, modifierHeld },
            () => accepts,
          );
          if (over !== 'empty-canvas' || !modifierHeld || !accepts) {
            expect(drop).toBeNull();
            return;
          }
          // The preview draws from this same answer, so the ghost and the
          // authored Resource cannot land in different places.
          expect(drop).toEqual({
            sourceId: RESOURCE_A,
            position: { x: x - RESOURCE_SIZE.width / 2, y: y - RESOURCE_SIZE.height / 2 },
          });
        },
      ),
    );
  });
});

/**
 * The precedence rule: two sources, one answer.
 *
 * The rule is `docs/requirements/rendering.md` RD-55: a connection target within
 * React Flow's connection radius outranks the element under the pointer. `getClosestHandle` resolves
 * `toNode` by distance to a *handle* within `connectionRadius` — 20 at the
 * pinned 12.11.2 — so it is non-null over blank canvas near a handle and null
 * over the middle of a Resource, whose centre is some 73px from the nearest handle
 * at 260x146. Neither source answers alone, and a connection target in range
 * outranks the element underneath.
 *
 * Six cases is the **whole** domain rather than a sample of it, which is why
 * there is no property test here: fast-check would resample these same six and
 * prove less.
 */
describe('composing the two answers to a drop target', () => {
  /**
   * Every `ElementDropTarget`, enumerated once and compiler-checked both ways.
   *
   * The mapped type demands each member as a key **and** as its own value, so a
   * member added to the union cannot be answered with an existing one; and the
   * list both tables run over is derived from it, so the enumeration and the
   * union cannot fall out of step. Do not reduce it to a
   * `Record<ElementDropTarget, …>` over a separate tuple: that checks only the
   * keys, so `toolbar: 'resource'` compiles and a new member goes untested.
   */
  const EVERY_ELEMENT = Object.values({
    resource: 'resource',
    'empty-canvas': 'empty-canvas',
    'off-canvas': 'off-canvas',
  } satisfies { [K in ElementDropTarget]: K });

  it.each(EVERY_ELEMENT)('reports %s underneath when React Flow resolved no target', (element) => {
    expect(dropTarget({ connectionTarget: false, element })).toBe(element);
  });

  it.each(EVERY_ELEMENT)('lets a connection target in range outrank %s underneath', (element) => {
    expect(dropTarget({ connectionTarget: true, element })).toBe('connection-target');
  });
});
