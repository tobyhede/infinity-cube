import { EMBEDDING_RESOURCE_Z_INDEX } from '@project/react-flow-adapter';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_ASSET_REF,
  spaceSnapshotSchema,
  uuidSchema,
  type ResourceDocument,
  type ResourceId,
  type SpaceSnapshot,
  type UUID,
} from '@project/core';
import { isOfKind } from '@project/plugins/testing';
import {
  MemorySpaceBackend,
  MemorySpaceBackendTestControl,
  type SpaceSession,
} from '@project/persistence';
import { canvasElement } from '../src/canvas-element';
import { EMBEDDED_EDGE_TYPE, embeddedNodeId } from '../src/embedded-map';
import { createOpenSpaces, type OpenSpaces } from '../src/open-spaces';
import { OpenSpacesApplication } from '../src/components/OpenSpacesApplication';
import { recordingHistory } from './browser-history';
import { mountSettled } from './settled-mount';
import { newUuid } from '@project/core';
import { anyPresentControl, beginRename, openSpaceMenu, unavailable } from './command-dock';
import { CANVAS } from '../src/space-authoring';
import { refusingFullscreen } from './fullscreen';
import { unlinkedPresentations } from './presentations';
import { stubResizeObserver } from './resize-observer';
import { holdCanvasPolicy } from './map-surfaces';
import { withTestAssets } from './markdown-texts';

/**
 * What an Open Space Resource *shows* (ADR 0068).
 *
 * `space-resource-selection.test.tsx` holds the two selections the Resource authors;
 * this file holds what those selections then draw. The two claims that matter
 * are that the Map drawn is the **Resource's** and never the target Space's own
 * — the target's `defaultMap` here is deliberately not the one the Resource
 * selects — and that target editing, draft ownership and retained reads remain
 * coherent inside the containing canvas as a sub flow.
 *
 * The application half of the evidence ADR 0052 requires; the Ladle half is
 * `stories/surfaces/space-resource-embedded-map.stories.tsx`.
 */

const META_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const META_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const META_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const META_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const META_TO_HOME_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const META_TO_TARGET_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000006');

const HOME_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000010');
const HOME_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000011');
const HOME_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000012');
const HOME_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000013');
const SPACE_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000014');

const TARGET_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000020');
const SELECTED_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000021');
const SELECTED_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000022');
const OTHER_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000023');
const OTHER_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000024');
const DRAWN_A = uuidSchema.parse('00000000-0000-4000-8000-000000000025');
const DRAWN_B = uuidSchema.parse('00000000-0000-4000-8000-000000000026');
const UNPLACED = uuidSchema.parse('00000000-0000-4000-8000-000000000027');

/**
 * A Map and Graph of the target that the target does not hold: the dangling
 * selection left behind when the Map a Space Resource named is deleted.
 *
 * A Space Resource selects from the moment it exists (ADR 0079), so a stored pair
 * that resolves to nothing is this and never an unmade choice.
 */
const DELETED_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000028');
const DELETED_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000029');

/** Two Spaces no backend holds, each reached by a Space Resource of its own. */
const GONE_A_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000050');
const GONE_B_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000051');
const GONE_A_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000052');
const GONE_B_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000053');
const GONE_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000054');
const GONE_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000055');

/**
 * The target: two Maps over three Resources, and the one the Resource selects is
 * **not** the Space's own `defaultMap`.
 *
 * That asymmetry is the fixture's whole job. With one Map, or with the
 * selected one also being the default, a Resource reading the target's own
 * selection would draw exactly what a Resource reading its own does.
 */
const target: SpaceSnapshot = spaceSnapshotSchema.parse({
  id: TARGET_ID,
  document: {
    version: 1,
    title: 'Architecture',
    maps: [
      {
        id: SELECTED_MAP_ID,
        title: 'Collection 1',
        kind: 'positioned',
        positions: {
          [DRAWN_A]: { x: 0, y: 0 },
          [DRAWN_B]: { x: 264, y: 0 },
        },
        graphs: [
          { id: SELECTED_GRAPH_ID, title: 'Overview', edges: [{ from: DRAWN_A, to: DRAWN_B }] },
        ],
      },
      {
        id: OTHER_MAP_ID,
        title: 'Collection 2',
        kind: 'positioned',
        positions: { [UNPLACED]: { x: 0, y: 0 } },
        graphs: [{ id: OTHER_GRAPH_ID, title: 'Second pass', edges: [] }],
      },
    ],
    defaultMap: OTHER_MAP_ID,
  },
  resources: [
    {
      id: DRAWN_A,
      document: { title: 'Intake', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
    {
      id: DRAWN_B,
      document: { title: 'Storage', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
    {
      id: UNPLACED,
      document: {
        title: 'Elsewhere entirely',
        kind: 'markdown',
        content: { url: EMPTY_ASSET_REF },
      },
    },
  ],
});

/** Home, holding one Space Resource the Map has already Opened (ADR 0064). */
const home = (spaceResource: ResourceDocument): SpaceSnapshot =>
  spaceSnapshotSchema.parse({
    id: HOME_ID,
    document: {
      version: 1,
      title: 'Home',
      maps: [
        {
          id: HOME_MAP_ID,
          title: 'Map 1',
          kind: 'positioned',
          positions: {
            [HOME_RESOURCE_ID]: { x: 10, y: 20 },
            [SPACE_RESOURCE_ID]: {
              x: 600,
              y: 20,
              content: { open: true },
              size: { width: 700, height: 500 },
            },
          },
          graphs: [{ id: HOME_GRAPH_ID, title: 'Graph 1', edges: [] }],
        },
      ],
      defaultMap: HOME_MAP_ID,
    },
    resources: [
      {
        id: HOME_RESOURCE_ID,
        document: { title: 'Start here', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
      },
      { id: SPACE_RESOURCE_ID, document: spaceResource },
    ],
  });

const meta: SpaceSnapshot = spaceSnapshotSchema.parse({
  id: META_ID,
  document: {
    version: 1,
    title: 'Meta',
    maps: [
      {
        id: META_MAP_ID,
        title: 'Map 1',
        kind: 'positioned',
        positions: {
          [META_RESOURCE_ID]: { x: 0, y: 0 },
          [META_TO_HOME_ID]: { x: 300, y: 0 },
          [META_TO_TARGET_ID]: { x: 600, y: 0 },
        },
        graphs: [{ id: META_GRAPH_ID, title: 'Graph 1', edges: [] }],
      },
    ],
    defaultMap: META_MAP_ID,
  },
  resources: [
    {
      id: META_RESOURCE_ID,
      document: { title: 'Meta', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
    {
      id: META_TO_HOME_ID,
      document: {
        title: 'Home',
        kind: 'space',
        content: { spaceId: HOME_ID, map: HOME_MAP_ID, graph: HOME_GRAPH_ID },
      },
    },
    {
      id: META_TO_TARGET_ID,
      document: {
        title: 'Architecture',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: OTHER_MAP_ID, graph: OTHER_GRAPH_ID },
      },
    },
  ],
});

async function mount(value: SpaceSnapshot): Promise<SpaceSession> {
  return (await mountOpenSpaces(value)).session;
}

/** {@link mount}, answering the Open Spaces it mounted as well. */
async function mountOpenSpaces(
  value: SpaceSnapshot,
  drawn: SpaceSnapshot = target,
): Promise<{ readonly session: SpaceSession; readonly spaces: OpenSpaces }> {
  const backend = new MemorySpaceBackend(
    META_ID,
    [meta, value, drawn].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
  );
  const spaces = createOpenSpaces({
    fullscreen: refusingFullscreen,
    presentations: unlinkedPresentations,
    backend,
    metaSpaceId: META_ID,
    metaSpaceTitle: meta.document.title,
    newId: newUuid,
    history: recordingHistory(),
  });
  const initial = await spaces.open(HOME_ID);
  await mountSettled(<OpenSpacesApplication spaces={spaces} initial={initial} />);
  return { session: initial.session, spaces };
}

/** Open the drawn Intake through its rail, then edit its source. */
const beginEmbeddedEdit = async (): Promise<void> => {
  fireEvent.click(
    within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
  );
  // The Open lands at once and its text is read after (ADR 0178): Edit is
  // offered on the Open Resource once that text is drawn.
  await within(controlsOf(embeddedNode(DRAWN_A))).findByRole('button', { name: /Close Resource/ });
  fireEvent.click(
    await within(controlsOf(embeddedNode(DRAWN_A))).findByRole('button', { name: /Edit Resource/ }),
  );
  // The edit is drawn in the Editor Drawer, whose Save is available once the
  // edit holds its Claim (ADR 0192).
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /^Save Resource/ })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    ),
  );
};

const queryEmbeddedNode = (resourceId: ResourceId): HTMLElement | null => {
  const node = document.querySelector(
    `.react-flow__node[data-id="${embeddedNodeId(SPACE_RESOURCE_ID, resourceId)}"]`,
  );
  return node instanceof HTMLElement ? node : null;
};

/** The same query where its absence is a broken test rather than a claim. */
const embeddedNode = (resourceId: ResourceId): HTMLElement => {
  const node = queryEmbeddedNode(resourceId);
  if (node === null) throw new Error(`no embedded node is drawn for ${resourceId}`);
  return node;
};

/** A Resource of the *containing* Map, by the node the canvas draws it as. */
const containingNode = (resourceId: ResourceId): HTMLElement => {
  const node = document.querySelector(`.react-flow__node[data-id="${resourceId}"]`);
  if (!(node instanceof HTMLElement)) throw new Error(`no node is drawn for ${resourceId}`);
  return node;
};

/** The toolbar a Resource's node draws its commands in, if it is drawn now. */
const railFor = (node: HTMLElement): HTMLElement | null => {
  const id = node.dataset['id'];
  if (id === undefined) return null;
  const rail = document.querySelector(`[data-resource-rail-for="${id}"]`);
  return rail instanceof HTMLElement ? rail : null;
};

/**
 * A Resource's commands, selecting the Resource first when they are not drawn.
 *
 * The commands float in React Flow's `NodeToolbar`, portalled outside the node,
 * and are drawn only while the Resource is the one selected or while a content or
 * portal edit runs on it (`ResourceNode`). A click on the node wrapper is React
 * Flow's own selection gesture.
 */
const queryControlsOf = (node: HTMLElement): HTMLElement | null => {
  const drawn = railFor(node);
  if (drawn !== null) return drawn;
  fireEvent.click(node);
  return railFor(node);
};

/** {@link queryControlsOf}, where no toolbar is a broken test rather than a claim. */
const controlsOf = (node: HTMLElement): HTMLElement => {
  const rail = queryControlsOf(node);
  if (rail === null) throw new Error(`no toolbar is drawn for ${node.dataset['id'] ?? 'the node'}`);
  return rail;
};

/** One named command of a Resource, or null when the Resource offers none by that name. */
const queryCommand = (node: HTMLElement, name: RegExp | string): HTMLElement | null => {
  const rail = queryControlsOf(node);
  return rail === null ? null : within(rail).queryByRole('button', { name });
};

/** Put the Space Resource into portal Edit so its embedded Map can be authored. */
const beginPortalEdit = (parent: HTMLElement): void => {
  fireEvent.click(within(controlsOf(parent)).getByRole('button', { name: /^Edit Resource/ }));
};

/** An embedded Resource drawn by a named Space Resource rather than by `SPACE_RESOURCE_ID`. */
const embeddedNodeOf = (parentId: ResourceId, resourceId: ResourceId): HTMLElement => {
  const node = document.querySelector(
    `.react-flow__node[data-id="${embeddedNodeId(parentId, resourceId)}"]`,
  );
  if (!(node instanceof HTMLElement))
    throw new Error(`no embedded node is drawn for ${resourceId} under ${parentId}`);
  return node;
};

/** The Space a Space Resource inside the drawn target draws: one Map, one Resource. */
const THIRD_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000030');
const THIRD_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000031');
const THIRD_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000032');
const THIRD_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000033');

/**
 * Home drawing the target, whose Storage is replaced by an Open Space Resource,
 * Deeper, drawing a third Space: a Space Resource inside an embedded Map.
 */
async function mountNested(): Promise<OpenSpaces> {
  const third = spaceSnapshotSchema.parse({
    id: THIRD_ID,
    document: {
      version: 1,
      title: 'Nested target',
      defaultMap: THIRD_MAP_ID,
      maps: [
        {
          id: THIRD_MAP_ID,
          title: 'Nested Map',
          kind: 'positioned',
          positions: { [THIRD_RESOURCE_ID]: { x: 0, y: 0 } },
          graphs: [{ id: THIRD_GRAPH_ID, title: 'Nested Graph', edges: [] }],
        },
      ],
    },
    resources: [
      {
        id: THIRD_RESOURCE_ID,
        document: { title: 'Nested content', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
      },
    ],
  });
  const nestedTarget = spaceSnapshotSchema.parse({
    ...target,
    resources: target.resources.map((resource) =>
      resource.id === DRAWN_B
        ? {
            ...resource,
            document: {
              title: 'Deeper',
              kind: 'space',
              content: { spaceId: THIRD_ID, map: THIRD_MAP_ID, graph: THIRD_GRAPH_ID },
            },
          }
        : resource,
    ),
    document: {
      ...target.document,
      maps: target.document.maps?.map((m) =>
        m.id !== SELECTED_MAP_ID
          ? m
          : {
              ...m,
              positions: {
                ...m.positions,
                [DRAWN_B]: {
                  x: 264,
                  y: 0,
                  content: { open: true },
                  size: { width: 700, height: 500 },
                },
              },
            },
      ),
    },
  });
  const value = home({
    title: 'Elsewhere',
    kind: 'space',
    content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
  });
  const backend = new MemorySpaceBackend(
    META_ID,
    [meta, value, nestedTarget, third].map((snapshot) => ({
      snapshot,
      revision: 0n,
      exportedRevision: null,
    })),
  );
  const spaces = createOpenSpaces({
    fullscreen: refusingFullscreen,
    presentations: unlinkedPresentations,
    backend,
    metaSpaceId: META_ID,
    metaSpaceTitle: meta.document.title,
    newId: newUuid,
    history: recordingHistory(),
  });
  const initial = await spaces.open(HOME_ID);
  await mountSettled(<OpenSpacesApplication spaces={spaces} initial={initial} />);
  return spaces;
}

beforeAll(() => {
  stubResizeObserver();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
  HTMLElement.prototype.scrollIntoView = () => undefined;
});

afterAll(() => vi.unstubAllGlobals());

describe('the Map an Open Space Resource draws', () => {
  it.each(['failed', 'conflicted'] as const)(
    'reports embedded %s persistence on its target entry and exposes recovery only there',
    async (kind) => {
      const value = home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      });
      const control = new MemorySpaceBackendTestControl();
      const backend = new MemorySpaceBackend(
        META_ID,
        [meta, value, target].map((snapshot) => ({
          snapshot,
          revision: 0n,
          exportedRevision: null,
        })),
        control,
      );
      const spaces = createOpenSpaces({
        fullscreen: refusingFullscreen,
        presentations: unlinkedPresentations,
        backend,
        metaSpaceId: META_ID,
        metaSpaceTitle: meta.document.title,
        newId: newUuid,
        history: recordingHistory(),
      });
      const initial = await spaces.open(HOME_ID);
      render(withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />));
      await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
      beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
      const remote = { ...target, document: { ...target.document, title: 'Remote Architecture' } };
      control.queueResult(
        kind === 'failed'
          ? { kind: 'retryable-failure', code: 'network' }
          : {
              kind: 'conflict',
              conflicts: [
                {
                  spaceId: TARGET_ID,
                  current: { snapshot: remote, revision: 1n, exportedRevision: null },
                },
              ],
            },
      );
      fireEvent.click(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
      );
      await waitFor(() =>
        expect(spaces.entry(TARGET_ID)?.session.getState().persistence.kind).toBe(kind),
      );
      expect(spaces.getState().entries.some((entry) => entry.id === TARGET_ID)).toBe(false);
      const leaving = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(leaving);
      expect(leaving.defaultPrevented).toBe(true);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
      expect(initial.session.getState().working).toEqual(value);
      expect(spaces.getState().activeSpaceId).toBe(HOME_ID);
      await act(async () => {
        await spaces.enter(TARGET_ID, SELECTED_MAP_ID, SELECTED_GRAPH_ID);
      });
      await waitFor(() => expect(spaces.getState().activeSpaceId).toBe(TARGET_ID));
      if (kind === 'failed') {
        fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
      } else {
        const dialog = await screen.findByRole('alertdialog', { name: 'Changes conflict' });
        expect(within(dialog).getByRole('button', { name: 'Keep local and retry' })).toBeTruthy();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Reload' }));
      }
      await waitFor(() =>
        expect(spaces.entry(TARGET_ID)?.session.getState().persistence.kind).toBe('settled'),
      );
      expect(screen.queryByRole('alertdialog')).toBeNull();
      const settledLeave = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(settledLeave);
      expect(settledLeave.defaultPrevented).toBe(false);
      expect(initial.session.getState().working).toEqual(value);
      if (kind === 'conflicted')
        expect(spaces.entry(TARGET_ID)?.session.getState().working).toEqual(remote);
    },
  );

  /**
   * A refused rail rename is answered twice, each by its owner: the editor
   * holds the draft open on the sentence, and the drawn target Space's command
   * outcomes hold the report, named for that Space, until it is dismissed.
   */
  it('holds a refused rail Map rename open and names its drawn Space in the notice', async () => {
    const session = await mount(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    // The shown Space is authored only under the Claim Edit takes.
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    fireEvent.click(
      within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByTestId('space-resource-map'),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const editor = await screen.findByRole('textbox', { name: 'Map name' });
    fireEvent.change(editor, { target: { value: '' } });
    fireEvent.keyDown(editor, { key: 'Enter' });

    expect(screen.getByRole('textbox', { name: 'Map name' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Map name' })).toHaveAccessibleDescription(
      'A Map title is required.',
    );
    const dismiss = await screen.findByRole('button', {
      name: 'Dismiss: Architecture: Map unchanged',
    });
    fireEvent.click(dismiss);
    await waitFor(() =>
      expect(screen.queryByText('Architecture: Map unchanged')).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('textbox', { name: 'Map name' })).toBeInTheDocument();
    expect(session.getState().working.resources).toHaveLength(2);
  });

  /**
   * A refused rail Graph rename is answered as a Map rename is: the editor
   * holds the draft open, and the target Space's command outcomes hold
   * the report as "Graph unchanged". The rail says no sentence of its own.
   */
  it('holds a refused rail Graph rename open and names its drawn Space in the notice', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const otherMapId = uuidSchema.parse('00000000-0000-4000-8000-0000000000f1');
    const firstMap = value.document.maps?.[0];
    if (firstMap === undefined) throw new Error('Home must have a Map');
    const { spaces } = await mountOpenSpaces({
      ...value,
      document: {
        ...value.document,
        maps: [
          ...(value.document.maps ?? []),
          {
            ...firstMap,
            id: otherMapId,
            title: 'Another drawing',
            graphs: [
              {
                id: uuidSchema.parse('00000000-0000-4000-8000-0000000000f2'),
                title: 'Other',
                edges: [],
              },
            ],
            activeGraph: undefined,
          },
        ],
      },
    });
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    // The shown Space is authored only under the Claim Edit takes.
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    fireEvent.click(
      within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByTestId('space-resource-graph'),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const editor = await screen.findByRole('textbox', { name: 'Graph name' });
    fireEvent.change(editor, { target: { value: '' } });
    fireEvent.keyDown(editor, { key: 'Enter' });

    expect(screen.getByRole('textbox', { name: 'Graph name' })).toHaveAccessibleDescription(
      'A Graph title is required.',
    );
    await screen.findByRole('button', {
      name: 'Dismiss: Architecture: Graph unchanged',
    });
    expect(screen.getAllByText('A Graph title is required.')).toHaveLength(2);
    fireEvent.keyDown(editor, { key: 'Escape' });
    expect(
      screen.getByRole('button', { name: 'Dismiss: Architecture: Graph unchanged' }),
    ).toBeInTheDocument();
    const targetComposition = spaces.entry(TARGET_ID);
    act(() => spaces.browserLocation.chooseMap(otherMapId));
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    expect(spaces.entry(TARGET_ID)).toBe(targetComposition);
    await screen.findByRole('button', { name: 'Dismiss: Architecture: Graph unchanged' });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss: Architecture: Graph unchanged' }));
    await waitFor(() =>
      expect(screen.queryByText('Architecture: Graph unchanged')).not.toBeInTheDocument(),
    );
  });

  /**
   * A refused rail Map deletion is said once, by the target Space's
   * command outcomes: the rail reports no sentence of its own beside the
   * notice, whose dismissal would otherwise leave a second copy behind.
   *
   * Refused through a spy on the target's Space Resource lifecycle, because
   * its refusals are races or recovery states no mount can stage.
   */
  it('says a refused rail Map deletion once, naming the drawn Space', async () => {
    const { spaces } = await mountOpenSpaces(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    const entry = spaces.entry(TARGET_ID);
    if (entry === undefined) throw new Error('the target is not embedded');
    vi.spyOn(entry.spaceResources, 'deleteMap').mockResolvedValue({
      kind: 'refused',
      refusal: { code: 'map-not-found', mapId: SELECTED_MAP_ID },
    });
    // The shown Space is authored only under the Claim Edit takes.
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    fireEvent.click(
      within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByTestId('space-resource-map'),
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete Collection 1' }));
    const question = await screen.findByRole('alertdialog', {
      name: 'Delete “Collection 1” from this Space?',
    });
    fireEvent.click(within(question).getByRole('button', { name: 'Delete Map' }));

    const dismiss = await screen.findByRole('button', {
      name: 'Dismiss: Architecture: Map not deleted',
    });
    await waitFor(() =>
      expect(
        within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByTestId('space-resource-map'),
      ).toBeEnabled(),
    );
    expect(screen.getAllByText('This Map is no longer part of the Space.')).toHaveLength(1);
    fireEvent.click(dismiss);
    await waitFor(() =>
      expect(screen.queryByText('Architecture: Map not deleted')).not.toBeInTheDocument(),
    );
    expect(screen.queryByText('This Map is no longer part of the Space.')).not.toBeInTheDocument();
    expect(entry.app.currentSpace().maps).toHaveLength(2);
  });

  it('creates by keyboard in the selected drawing and continues naming there', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const { spaces } = await mountOpenSpaces(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(queryCommand(embeddedNode(DRAWN_A), /Open Resource/)).not.toBeNull(),
    );
    fireEvent.focus(embeddedNode(DRAWN_A));
    fireEvent.keyDown(embeddedNode(DRAWN_A), { key: 'c' });
    await waitFor(() =>
      expect(spaces.entry(TARGET_ID)?.session.getState().working.resources).toHaveLength(4),
    );
    expect(spaces.entry(HOME_ID)?.session.getState().working.resources).toHaveLength(2);
    const editor = await screen.findByRole('textbox', { name: 'Resource title' });
    expect(editor.closest('.react-flow__node')?.getAttribute('data-id')).toMatch(/^embedded:/);
  });

  it('draws a Space Resource drawing a Map embedding over its neighbours', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    await mount(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    expect(containingNode(SPACE_RESOURCE_ID).style.zIndex).toBe(String(EMBEDDING_RESOURCE_Z_INDEX));
    expect(Number(embeddedNode(DRAWN_A).style.zIndex)).toBeGreaterThan(EMBEDDING_RESOURCE_Z_INDEX);
    // Its neighbour draws no embedding and is not raised.
    expect(containingNode(HOME_RESOURCE_ID).style.zIndex).not.toBe(
      String(EMBEDDING_RESOURCE_Z_INDEX),
    );
  });

  /**
   * Edit and Done are one rail control, and the release that ends the portal
   * Edit keeps it drawn, so a keyboard author's focus stays on it (ADR 0064).
   */
  it('keeps the focus on the rail control across Edit and Done', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    await mount(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    const parent = containingNode(SPACE_RESOURCE_ID);
    const edit = within(controlsOf(parent)).getByRole('button', { name: /^Edit Resource/ });
    act(() => edit.focus());
    fireEvent.click(edit);
    const done = await waitFor(() =>
      within(controlsOf(parent)).getByRole('button', { name: /^Done editing Resource/ }),
    );
    expect(document.activeElement).toBe(done);
    fireEvent.click(done);
    const again = await waitFor(() =>
      within(controlsOf(parent)).getByRole('button', { name: /^Edit Resource/ }),
    );
    expect(document.activeElement).toBe(again);
  });

  it('keeps the embedded Map inert until Edit, and Done returns it to Read', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    await mount(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    expect(queryCommand(embeddedNode(DRAWN_A), /Open Resource/)).toBeNull();
    const parent = containingNode(SPACE_RESOURCE_ID);
    expect(within(controlsOf(parent)).getByRole('button', { name: /Edit Resource/ })).toBeTruthy();
    beginPortalEdit(parent);
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
      ).toBeTruthy(),
    );
    expect(
      within(controlsOf(parent)).getByRole('button', { name: /Done editing Resource/ }),
    ).toBeTruthy();
    fireEvent.click(
      within(controlsOf(parent)).getByRole('button', { name: /Done editing Resource/ }),
    );
    await waitFor(() => expect(queryCommand(embeddedNode(DRAWN_A), /Open Resource/)).toBeNull());
    expect(within(controlsOf(parent)).getByRole('button', { name: /Edit Resource/ })).toBeTruthy();
  });

  /**
   * The canvas's own policy is the ceiling its first-level drawn Maps inherit
   * (ADR 0112): a portal Edit begun while the canvas authored stops authoring
   * the drawn Map once the canvas surface holds the inert policy.
   */
  it('keeps a drawn Map inert under a canvas surface that holds the inert policy', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const { spaces } = await mountOpenSpaces(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(embeddedNode(DRAWN_A).className.split(/\s+/)).not.toContain('nodrag'),
    );
    const surface = spaces.entry(HOME_ID)?.app.surface;
    if (surface === undefined) throw new Error('Home is not open');
    act(() => holdCanvasPolicy(surface, 'inert'));
    await waitFor(() => expect(embeddedNode(DRAWN_A).className.split(/\s+/)).toContain('nodrag'));
    expect(embeddedNode(DRAWN_A).style.pointerEvents).toBe('none');
  });

  /**
   * The canvas root captures wheel to author framing. ADR 0064
   * forbids `nowheel` on an Open Resource, so the editing Space Resource must not
   * take that class — the capture listener is the wheel, not a hole in the
   * host viewport.
   */
  it('does not put nowheel on an Open Space Resource in portal Edit, and wheel still authors its framing', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const session = await mount(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
      ).toBeTruthy(),
    );
    const parent = containingNode(SPACE_RESOURCE_ID);
    expect(parent.className.split(/\s+/)).not.toContain('nowheel');
    fireEvent.wheel(parent, { deltaY: -120, bubbles: true });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    const resource = session
      .getState()
      .working.resources.find((candidate) => candidate.id === SPACE_RESOURCE_ID);
    if (resource === undefined || !isOfKind(resource.document, 'space'))
      throw new Error('Space Resource missing');
    expect(resource.document.content.framing?.zoom).toBe(1.1);
  });

  it('lands a framing still pending when the Space Resource leaves the Map in portal Edit', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const session = await mount(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
      ).toBeTruthy(),
    );
    fireEvent.wheel(containingNode(SPACE_RESOURCE_ID), { deltaY: -120, bubbles: true });
    // Inside the debounce, the Map stops placing it, so its embedding unmounts
    // with the framing still pending.
    const working = session.getState().working;
    act(() =>
      session.submit({
        ...working,
        document: {
          ...working.document,
          maps: (working.document.maps ?? []).map((authored) => ({
            ...authored,
            positions: Object.fromEntries(
              Object.entries(authored.positions).filter(([id]) => id !== SPACE_RESOURCE_ID),
            ),
          })),
        },
      }),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    const resource = session
      .getState()
      .working.resources.find((candidate) => candidate.id === SPACE_RESOURCE_ID);
    if (resource === undefined || !isOfKind(resource.document, 'space'))
      throw new Error('Space Resource missing');
    expect(resource.document.content.framing?.zoom).toBe(1.1);
  });

  it('selects nothing when the Space Resource leaves the Map in portal Edit, and selects it on Done', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const { session, spaces } = await mountOpenSpaces(value);
    const adapter = spaces.entry(HOME_ID)?.app.adapter;
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());

    // Done ends the Edit through the Space Resource's own rail: it is selected.
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    const parent = containingNode(SPACE_RESOURCE_ID);
    fireEvent.click(
      await within(controlsOf(parent)).findByRole('button', { name: /^Done editing Resource/ }),
    );
    await waitFor(() =>
      expect(adapter?.getState().selection).toEqual({
        kind: 'resource',
        resourceId: SPACE_RESOURCE_ID,
      }),
    );

    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await within(controlsOf(containingNode(SPACE_RESOURCE_ID))).findByRole('button', {
      name: /^Done editing Resource/,
    });
    act(() => adapter?.getState().clearSelection());
    // The Map stops placing it, so its embedding unmounts with the Edit: it is
    // no longer drawn, so nothing selects it.
    const working = session.getState().working;
    act(() =>
      session.submit({
        ...working,
        document: {
          ...working.document,
          maps: (working.document.maps ?? []).map((authored) => ({
            ...authored,
            positions: Object.fromEntries(
              Object.entries(authored.positions).filter(([id]) => id !== SPACE_RESOURCE_ID),
            ),
          })),
        },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).toBeNull());
    expect(adapter?.getState().selection).toEqual({ kind: 'none' });
  });

  /**
   * A Space Resource in Edit stays among `editingEmbeds` after Present or a
   * chrome rename withdraws canvas authoring, so the wheel must not keep
   * authoring its Frame.
   */
  it('does not author portal framing from wheel while presenting', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const session = await mount({
      ...value,
      document: {
        ...value.document,
        maps: value.document.maps?.map((m) => ({
          ...m,
          graphs: m.graphs.map((graph) => ({
            ...graph,
            edges: [{ from: HOME_RESOURCE_ID, to: SPACE_RESOURCE_ID }],
          })),
        })),
      },
    });
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
      ).toBeTruthy(),
    );
    fireEvent.click(anyPresentControl());
    await waitFor(() => expect(screen.getByTestId('presenting-chrome')).toBeVisible());
    fireEvent.wheel(containingNode(SPACE_RESOURCE_ID), { deltaY: -120, bubbles: true });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    const resource = session
      .getState()
      .working.resources.find((candidate) => candidate.id === SPACE_RESOURCE_ID);
    if (resource === undefined || !isOfKind(resource.document, 'space'))
      throw new Error('Space Resource missing');
    expect(resource.document.content.framing).toBeUndefined();
  });

  it('does not author portal framing from wheel during a chrome Space rename', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const session = await mount(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
      ).toBeTruthy(),
    );
    openSpaceMenu('Home');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    expect(screen.getByRole('textbox', { name: 'Space name' })).toBeTruthy();
    fireEvent.wheel(containingNode(SPACE_RESOURCE_ID), { deltaY: -120, bubbles: true });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    const resource = session
      .getState()
      .working.resources.find((candidate) => candidate.id === SPACE_RESOURCE_ID);
    if (resource === undefined || !isOfKind(resource.document, 'space'))
      throw new Error('Space Resource missing');
    expect(resource.document.content.framing).toBeUndefined();
  });

  /**
   * The canvas's transient withdrawals restrict a drawn Map's gestures as they
   * restrict the canvas's own, and leave its policy alone (ADR 0112): an
   * authoring Map stays authoring while a chrome rename runs, so it is not
   * stamped inert, and its Resources still move.
   */
  it('keeps a drawn Map authoring during a chrome rename, its Resources moving as the canvas’s do', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    await mount(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() => expect(embeddedNode(DRAWN_A).classList).toContain('draggable'));

    openSpaceMenu('Home');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    expect(screen.getByRole('textbox', { name: 'Space name' })).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });

    expect(embeddedNode(DRAWN_A).classList).toContain('draggable');
    expect(embeddedNode(DRAWN_A).classList).not.toContain('nodrag');
  });

  /**
   * Two host Space Resources, both Open, both in portal Edit. Wheel is debounced
   * 160 ms so a burst on one portal is one Edit; a burst that crosses two
   * portals must still author each. A canvas-root listener with a single
   * pending slot would drop the first portal's framing when the second wheel
   * arrived inside the window.
   */
  it('authors framing on each Space Resource wheeled within the debounce window', async () => {
    const spaceResource: ResourceDocument = {
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    };
    const value = home(spaceResource);
    const session = await mount({
      ...value,
      resources: value.resources.map((resource) =>
        resource.id === HOME_RESOURCE_ID ? { ...resource, document: spaceResource } : resource,
      ),
      document: {
        ...value.document,
        maps: value.document.maps?.map((m) => ({
          ...m,
          positions: {
            ...m.positions,
            [HOME_RESOURCE_ID]: {
              x: 10,
              y: 20,
              content: { open: true },
              size: { width: 700, height: 500 },
            },
          },
        })),
      },
    });
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    await waitFor(() => expect(embeddedNodeOf(HOME_RESOURCE_ID, DRAWN_A)).toBeTruthy());
    const first = containingNode(SPACE_RESOURCE_ID);
    const second = containingNode(HOME_RESOURCE_ID);
    // One Claim at a time (ADR 0142): the first is authored in place, then Done
    // hands the canvas to the second, inside the debounce window.
    beginPortalEdit(first);
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
      ).toBeTruthy(),
    );
    fireEvent.wheel(first, { deltaY: -120, bubbles: true });
    fireEvent.click(
      within(controlsOf(first)).getByRole('button', { name: /^Done editing Resource/ }),
    );
    await waitFor(() => beginPortalEdit(second));
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNodeOf(HOME_RESOURCE_ID, DRAWN_A))).getByRole('button', {
          name: /Open Resource/,
        }),
      ).toBeTruthy(),
    );
    fireEvent.wheel(second, { deltaY: -120, bubbles: true });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    const authoredZoom = (resourceId: ResourceId): number | undefined => {
      const resource = session
        .getState()
        .working.resources.find((candidate) => candidate.id === resourceId);
      if (resource === undefined || !isOfKind(resource.document, 'space'))
        throw new Error('Space Resource missing');
      return resource.document.content.framing?.zoom;
    };
    expect(authoredZoom(SPACE_RESOURCE_ID)).toBe(1.1);
    expect(authoredZoom(HOME_RESOURCE_ID)).toBe(1.1);
  });

  /**
   * Unmounting while a wheel is still pending must not leave the framing only
   * in embedDrafts: cleanup flushes what has not landed.
   */
  it('persists a pending portal zoom when the canvas unmounts before the debounce', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, value, target].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const initial = await spaces.open(HOME_ID);
    const { unmount } = render(
      withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
      ).toBeTruthy(),
    );
    fireEvent.wheel(containingNode(SPACE_RESOURCE_ID), { deltaY: -120, bubbles: true });
    unmount();
    const resource = initial.session
      .getState()
      .working.resources.find((candidate) => candidate.id === SPACE_RESOURCE_ID);
    if (resource === undefined || !isOfKind(resource.document, 'space'))
      throw new Error('Space Resource missing');
    expect(resource.document.content.framing?.zoom).toBe(1.1);
  });

  it('keeps an embedded draft safe while offering Edit on a containing Resource', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    await mount({
      ...value,
      document: {
        ...value.document,
        maps: value.document.maps?.map((m) => ({
          ...m,
          graphs: m.graphs.map((graph) => ({
            ...graph,
            edges: [{ from: HOME_RESOURCE_ID, to: SPACE_RESOURCE_ID }],
          })),
        })),
      },
    });
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    expect(unavailable(anyPresentControl())).toBe(false);
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await beginEmbeddedEdit();
    const parent = document.querySelector(`.react-flow__node[data-id="${SPACE_RESOURCE_ID}"]`);
    if (!(parent instanceof HTMLElement)) throw new Error('Space Resource missing');
    expect(
      within(controlsOf(parent)).getByRole('button', { name: /Close Resource/ }),
    ).toHaveAttribute('aria-disabled', 'true');
    // Its view choice stays, so its chooser is drawn available (ED-83).
    expect(within(controlsOf(parent)).getByTestId('space-resource-map')).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    const sibling = document.querySelector(`.react-flow__node[data-id="${HOME_RESOURCE_ID}"]`);
    if (!(sibling instanceof HTMLElement)) throw new Error('Containing Markdown Resource missing');
    expect(queryCommand(sibling, /Edit Resource/)).toBeInTheDocument();
    expect(queryCommand(embeddedNode(DRAWN_B), /Open Resource/)).toBeInTheDocument();
    expect(unavailable(anyPresentControl())).toBe(true);
    // The unchanged edit ends at once from its tab's close control (ADR 0193).
    fireEvent.click(
      within(screen.getByRole('region', { name: /^Editing / })).getByLabelText(/^Close /),
    );
    await waitFor(() =>
      expect(
        within(controlsOf(parent)).getByRole('button', { name: /Close Resource/ }),
      ).not.toHaveAttribute('aria-disabled', 'true'),
    );
  }, 10_000);

  describe('while a source edit is open in the drawn Map, naming the tab to close first', () => {
    const REASON = 'Close the “Elsewhere / Intake” tab first.';
    const editInside = async (): Promise<HTMLElement> => {
      await mount(
        home({
          title: 'Elsewhere',
          kind: 'space',
          content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
        }),
      );
      await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
      beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
      await beginEmbeddedEdit();
      return containingNode(SPACE_RESOURCE_ID);
    };

    it('draws Close unavailable', async () => {
      const parent = await editInside();
      const close = within(controlsOf(parent)).getByRole('button', { name: /Close Resource/ });
      expect(close).toHaveAttribute('aria-disabled', 'true');
      expect(close).toHaveAccessibleDescription(REASON);
      fireEvent.click(close);
      expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull();
    }, 10_000);

    it('draws choosing another Map unavailable and leaves the Graph choice available', async () => {
      const parent = await editInside();
      fireEvent.click(within(controlsOf(parent)).getByTestId('space-resource-map'));
      const other = await screen.findByRole('menuitemradio', { name: 'Collection 2' });
      expect(other).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByRole('menu')).toHaveTextContent(REASON);
      fireEvent.click(other);
      expect(screen.getByRole('menuitemradio', { name: 'Collection 1' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull();
      expect(screen.getByRole('button', { name: /^Save Resource/ })).toBeEnabled();
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
      fireEvent.click(within(controlsOf(parent)).getByTestId('space-resource-graph'));
      expect(await screen.findByRole('menuitemradio', { name: 'Overview' })).not.toHaveAttribute(
        'aria-disabled',
        'true',
      );
    }, 10_000);

    it('draws Delete of the drawn Map unavailable', async () => {
      const parent = await editInside();
      fireEvent.click(within(controlsOf(parent)).getByTestId('space-resource-map'));
      const remove = await screen.findByRole('menuitem', { name: /^Delete Collection 1/ });
      expect(remove).toHaveAttribute('aria-disabled', 'true');
      expect(remove).toHaveTextContent(REASON);
      fireEvent.click(remove);
      expect(screen.queryByRole('alertdialog')).toBeNull();
    }, 10_000);
  });

  it('parks edits in the same drawn Map and restores a nested draft from the containing canvas', async () => {
    const session = await mount(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    const controls = (node: HTMLElement) => within(controlsOf(node));
    const outside = containingNode(HOME_RESOURCE_ID);
    const outsideContent = () =>
      session.getState().working.resources.find(({ id }) => id === HOME_RESOURCE_ID)?.document
        .content;
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    const storage = embeddedNode(DRAWN_B);
    await beginEmbeddedEdit();
    const intake = await screen.findByRole('textbox', { name: 'Markdown source of Intake' });
    fireEvent.paste(intake, { clipboardData: { getData: () => 'nested draft' } });
    // Away from either end of the draft, so the second paste shows where the caret is.
    for (const _ of ' draft') fireEvent.keyDown(intake, { key: 'ArrowLeft', keyCode: 37 });
    fireEvent.click(await controls(storage).findByRole('button', { name: /Edit Resource/ }));
    await screen.findByRole('textbox', { name: 'Markdown source of Storage' });
    fireEvent.click(await controls(outside).findByRole('button', { name: /Edit Resource/ }));
    const outerSource = await screen.findByRole('textbox', {
      name: 'Markdown source of Start here',
    });
    fireEvent.paste(outerSource, { clipboardData: { getData: () => 'outside draft' } });
    fireEvent.click(screen.getByRole('tab', { name: /Elsewhere Intake/ }));
    await waitFor(() => expect(intake).toHaveFocus());
    fireEvent.paste(intake, { clipboardData: { getData: () => ' restored' } });
    expect(intake).toHaveTextContent('nested restored draft');
    fireEvent.click(screen.getByRole('button', { name: /^Save Resource/ }));
    await waitFor(() => expect(embeddedNode(DRAWN_A)).toHaveTextContent('nested restored draft'));
    expect(
      await screen.findByRole('textbox', { name: 'Markdown source of Storage' }),
    ).toBeVisible();
    expect(outsideContent()).toEqual({ url: EMPTY_ASSET_REF });
    fireEvent.click(screen.getByRole('tab', { name: /Start here/ }));
    await waitFor(() => expect(outerSource).toHaveFocus());
    fireEvent.click(screen.getByRole('button', { name: /^Save Resource/ }));
    await waitFor(() => expect(screen.queryByRole('tab', { name: /Start here/ })).toBeNull());
    expect(outsideContent()).not.toEqual({ url: EMPTY_ASSET_REF });
    expect(
      await screen.findByRole('textbox', { name: 'Markdown source of Storage' }),
    ).toBeVisible();
  }, 15_000);

  /**
   * Done would release the Space Resource's Claim and draw its Map inert under
   * an edit still open in it, leaving the draft no Save and, parked, no way back
   * to its tab. It waits for the last edit inside instead (UI-109).
   */
  it.each(['selected', 'parked'] as const)(
    'keeps Done unavailable while an edit inside is %s, so its draft can still be saved',
    async (state) => {
      await mount(
        home({
          title: 'Elsewhere',
          kind: 'space',
          content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
        }),
      );
      await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
      const space = containingNode(SPACE_RESOURCE_ID);
      const done = () =>
        within(controlsOf(space)).getByRole('button', { name: /^Done editing Resource/ });
      beginPortalEdit(space);
      expect(unavailable(done())).toBe(false);
      await beginEmbeddedEdit();
      const intake = await screen.findByRole('textbox', { name: 'Markdown source of Intake' });
      fireEvent.paste(intake, { clipboardData: { getData: () => 'nested draft' } });
      if (state === 'parked') {
        fireEvent.click(
          await within(controlsOf(containingNode(HOME_RESOURCE_ID))).findByRole('button', {
            name: /Edit Resource/,
          }),
        );
        await screen.findByRole('textbox', { name: 'Markdown source of Start here' });
      }
      fireEvent.click(done());
      expect(unavailable(done())).toBe(true);
      if (state === 'parked') {
        fireEvent.click(screen.getByRole('tab', { name: /Elsewhere Intake/ }));
        await waitFor(() => expect(intake).toHaveFocus());
      }
      fireEvent.click(screen.getByRole('button', { name: /^Save Resource/ }));
      await waitFor(() => expect(embeddedNode(DRAWN_A)).toHaveTextContent('nested draft'));
      // The last edit inside has ended, so Done is offered again and ends Edit.
      await waitFor(() => expect(unavailable(done())).toBe(false));
      fireEvent.click(done());
      await waitFor(() => expect(queryCommand(space, /^Done editing Resource/)).toBeNull());
    },
    15_000,
  );

  it('names a draft in a drawn Map under its Space Resource when it protects a removal', async () => {
    const { spaces } = await mountOpenSpaces(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await beginEmbeddedEdit();
    expect(screen.getByRole('tab', { name: /Elsewhere Intake/ })).toBeInTheDocument();
    expect(spaces.pluginGate.protectedBy([DRAWN_A], SELECTED_MAP_ID)).toBe('Elsewhere / Intake');
  }, 15_000);

  it('allows only one content editor across two embeddings of the same target', async () => {
    const document: ResourceDocument = {
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    };
    const value = home(document);
    await mount({
      ...value,
      resources: value.resources.map((resource) =>
        resource.id === HOME_RESOURCE_ID ? { ...resource, document } : resource,
      ),
      document: {
        ...value.document,
        maps: value.document.maps?.map((m) => ({
          ...m,
          positions: {
            ...m.positions,
            [HOME_RESOURCE_ID]: {
              x: 10,
              y: 20,
              content: { open: true },
              size: { width: 700, height: 500 },
            },
          },
        })),
      },
    });
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    // While one Space Resource holds its Claim, the other offers no Edit of its
    // own: one Claim at a time (ADR 0142).
    await waitFor(() =>
      expect(queryCommand(containingNode(HOME_RESOURCE_ID), /^Edit Resource/)).toBeNull(),
    );
    await beginEmbeddedEdit();
    const duplicate = window.document.querySelector(
      `.react-flow__node[data-id="${embeddedNodeId(HOME_RESOURCE_ID, DRAWN_A)}"]`,
    );
    if (!(duplicate instanceof HTMLElement)) throw new Error('Duplicate embedded Resource missing');
    // The two draw one Map entry, so the duplicate is Open too; its drawing is
    // not authored, so it runs no edit of its own and offers none.
    expect(queryCommand(duplicate, /Save/)).toBeNull();
    expect(queryCommand(duplicate, /Edit Resource/)).toBeNull();
    expect(await screen.findAllByRole('textbox', { name: /Markdown source/ })).toHaveLength(1);
    // The unchanged edit ends at once from its tab's close control (ADR 0193).
    fireEvent.click(
      within(screen.getByRole('region', { name: /^Editing / })).getByLabelText(/^Close /),
    );
    await waitFor(() =>
      expect(screen.queryAllByRole('textbox', { name: /Markdown source/ })).toHaveLength(0),
    );
    // Either embedding can author this Resource once its own Space Resource
    // is in Edit. Switching which embedding may author requires ending the
    // first Space Resource's Edit (ED-37).
    fireEvent.click(
      within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByRole('button', {
        name: /^Done editing Resource/,
      }),
    );
    beginPortalEdit(containingNode(HOME_RESOURCE_ID));
    fireEvent.click(
      await within(controlsOf(duplicate)).findByRole('button', { name: /Edit Resource/ }),
    );
    expect(await screen.findByRole('textbox', { name: /Markdown source/ })).toBeTruthy();
    expect(queryCommand(embeddedNode(DRAWN_A), /Edit Resource/)).toBeNull();
  }, 10_000);

  /**
   * A drawn Resource edits in the one Editor Drawer, as one on the canvas does
   * (ADR 0192, ADR 0193), and its tab names the Space Resource whose Map draws
   * it, so it reads apart from a Resource of the same name on the outer Map.
   * Its edit nests under the Space Resource's Claim, so Save hands the Map back
   * to the Space Resource's Edit (ADR 0112).
   */
  it('edits a drawn Resource in the one Editor Drawer, named under its Space Resource, and Save returns to the Space Resource’s Edit', async () => {
    await mount(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await beginEmbeddedEdit();

    expect(screen.getAllByRole('region', { name: /^Editing / })).toHaveLength(1);
    const drawer = screen.getByRole('region', { name: 'Editing Intake' });
    const tab = within(drawer).getByRole('tab', { name: 'Elsewhere Intake' });
    // The tab draws the Resource's kind glyph, as the Editor Drawer design
    // story › Nested (PR 722) does.
    expect(tab.querySelector('[data-resource-kind="markdown"]')).not.toBeNull();
    const source = await within(drawer).findByRole('textbox', {
      name: 'Markdown source of Intake',
    });
    expect(within(embeddedNode(DRAWN_A)).queryByRole('textbox')).toBeNull();

    source.focus();
    fireEvent.keyDown(source, { key: 'a', ctrlKey: true });
    fireEvent.paste(source, { clipboardData: { getData: () => 'Edited in the drawn Map' } });
    fireEvent.click(within(drawer).getByRole('button', { name: /^Save Resource/ }));

    await waitFor(() => expect(screen.queryByRole('region', { name: /^Editing / })).toBeNull());
    await waitFor(() => expect(embeddedNode(DRAWN_A)).toHaveTextContent('Edited in the drawn Map'));
    // The Space Resource's Edit still runs: its Done is drawn and the drawn
    // Map still authors, and the focus is back on the drawn Resource.
    const parent = containingNode(SPACE_RESOURCE_ID);
    expect(
      within(controlsOf(parent)).getByRole('button', { name: /^Done editing Resource/ }),
    ).toBeTruthy();
    await waitFor(() => expect(embeddedNode(DRAWN_A)).toHaveFocus());
    expect(
      within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Edit Resource/ }),
    ).toBeTruthy();
  }, 10_000);

  it('edits a drawn Mermaid Resource in the one Editor Drawer, named under its Space Resource', async () => {
    const mermaidTarget = spaceSnapshotSchema.parse({
      ...target,
      resources: target.resources.map((resource) =>
        resource.id === DRAWN_A
          ? { ...resource, document: { ...resource.document, kind: 'mermaid' } }
          : resource,
      ),
    });
    await mountOpenSpaces(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
      mermaidTarget,
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await beginEmbeddedEdit();

    const drawer = screen.getByRole('region', { name: 'Editing Intake' });
    const tab = within(drawer).getByRole('tab', { name: 'Elsewhere Intake' });
    expect(tab.querySelector('[data-resource-kind="mermaid"]')).not.toBeNull();
    await within(drawer).findByRole('textbox', { name: 'Mermaid source of Intake' });
    expect(within(embeddedNode(DRAWN_A)).queryByRole('textbox')).toBeNull();

    fireEvent.click(within(drawer).getByRole('button', { name: /^Save Resource/ }));
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Editing / })).toBeNull());
    expect(
      within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByRole('button', {
        name: /^Done editing Resource/,
      }),
    ).toBeTruthy();
  }, 10_000);

  it('keeps a drawn Resource’s draft through Escape, and asks before its tab discards it', async () => {
    await mount(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await beginEmbeddedEdit();
    const drawer = screen.getByRole('region', { name: 'Editing Intake' });
    const source = await within(drawer).findByRole('textbox', {
      name: 'Markdown source of Intake',
    });
    source.focus();
    fireEvent.keyDown(source, { key: 'a', ctrlKey: true });
    fireEvent.paste(source, { clipboardData: { getData: () => 'A drawn draft' } });

    // Escape discards nothing in the Editor Drawer (ADR 0193).
    fireEvent.keyDown(source, { key: 'Escape' });
    expect(screen.getByRole('region', { name: 'Editing Intake' })).toBeInTheDocument();
    expect(source).toHaveTextContent('A drawn draft');

    fireEvent.click(within(drawer).getByLabelText('Close Elsewhere / Intake'));
    fireEvent.click(
      within(
        await screen.findByRole('alertdialog', {
          name: 'Discard your changes to Elsewhere / Intake?',
        }),
      ).getByRole('button', { name: 'Discard' }),
    );
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Editing / })).toBeNull());
    expect(embeddedNode(DRAWN_A)).not.toHaveTextContent('A drawn draft');
    expect(
      within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByRole('button', {
        name: /^Done editing Resource/,
      }),
    ).toBeTruthy();
  }, 10_000);

  /**
   * The two questions the containing canvas asks of one live embedded edit,
   * pinned together because they are read from one Set by different halves of
   * it. *Is any* embedding editing withdraws this canvas's own Resource controls
   * and every other embedding; *which* embedding is editing is what leaves the
   * one that owns the caret its editor.
   *
   * Driven through a **title** edit rather than a content edit, because that is
   * the arm the membership half is load-bearing for: a live content editor
   * survives its canvas being withdrawn (ADR 0064), so withdrawing every
   * embedding would still leave Save and Cancel standing and prove nothing. A
   * title caret is dropped the moment its canvas loses `authorOnCanvas`, so it
   * is gone the instant the editing embedding is withdrawn along with the rest.
   *
   * A single-embedding mount cannot tell the two halves apart either, so this
   * fixture draws the same target twice, from two Open Space Resources of the
   * containing Map.
   */
  it('withdraws the containing canvas for a live embedded edit and leaves that embedding its own', async () => {
    await mount(twoDrawingsOfTarget());
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    const editing = containingNode(SPACE_RESOURCE_ID);
    const other = containingNode(HOME_RESOURCE_ID);
    beginPortalEdit(editing);
    const otherEmbedded = embeddedNodeOf(HOME_RESOURCE_ID, DRAWN_A);
    await waitFor(() =>
      expect(
        within(embeddedNode(DRAWN_A)).getByRole('button', { name: 'Edit Title Intake' }),
      ).toBeTruthy(),
    );
    expect(
      within(controlsOf(editing)).getByRole('button', { name: /Close Resource/ }),
    ).toBeTruthy();
    // The sibling offers nothing to compete with the Claim, and its drawing is not authored.
    expect(within(controlsOf(other)).queryByRole('button', { name: /Close Resource/ })).toBeNull();
    expect(within(otherEmbedded).queryByRole('button', { name: 'Edit Title Intake' })).toBeNull();

    fireEvent.click(
      within(embeddedNode(DRAWN_A)).getByRole('button', { name: 'Edit Title Intake' }),
    );
    await waitFor(() =>
      expect(
        within(embeddedNode(DRAWN_A)).getByRole('textbox', { name: 'Resource title' }),
      ).toBeTruthy(),
    );

    // The embedding that owns the caret keeps its editor, and the containing
    // Resource's own controls go while it runs.
    expect(
      within(controlsOf(editing)).queryByRole('button', { name: /Close Resource/ }),
    ).toBeNull();
    expect(within(controlsOf(editing)).getByTestId('space-resource-map')).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    fireEvent.keyDown(
      within(embeddedNode(DRAWN_A)).getByRole('textbox', { name: 'Resource title' }),
      { key: 'Escape' },
    );
    await waitFor(() =>
      expect(
        within(controlsOf(editing)).getByRole('button', { name: /Close Resource/ }),
      ).toBeTruthy(),
    );
    // Done releases the Claim, and the sibling's commands come back.
    fireEvent.click(
      within(controlsOf(editing)).getByRole('button', { name: /^Done editing Resource/ }),
    );
    await waitFor(() =>
      expect(
        within(controlsOf(other)).getByRole('button', { name: /Close Resource/ }),
      ).toBeTruthy(),
    );
  });

  it('reclips a drawing that keeps its unlisted composition after Exit', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, value, target].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const initial = await spaces.open(HOME_ID);
    render(withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />));
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_B)).not.toBeNull());
    const previous = embeddedNode(DRAWN_B).style.clipPath;
    await act(async () => {
      await spaces.enter(TARGET_ID, SELECTED_MAP_ID, SELECTED_GRAPH_ID);
      await spaces.exit(TARGET_ID);
    });
    act(() => {
      initial.app.authoring.complete(CANVAS, {
        kind: 'resized-resource',
        resourceId: SPACE_RESOURCE_ID,
        size: { width: 400, height: 400 },
      });
    });
    await waitFor(() => expect(embeddedNode(DRAWN_B).style.clipPath).not.toBe(previous));
    expect(spaces.entry(TARGET_ID)).toBeDefined();
    expect(spaces.getState().entries.some((entry) => entry.id === TARGET_ID)).toBe(false);
    expect(queryCommand(embeddedNode(DRAWN_B), /Open Resource/)).toBeNull();
    await waitFor(() => expect(initial.session.getState().persistence.kind).toBe('settled'));
  });

  it('deletes inside an authoring drawing after Exit without listing its Space', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, value, target].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const initial = await spaces.open(HOME_ID);
    render(withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />));
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_B)).not.toBeNull());
    await act(async () => {
      await spaces.enter(TARGET_ID, SELECTED_MAP_ID, SELECTED_GRAPH_ID);
      await spaces.exit(TARGET_ID);
    });
    expect(spaces.entry(TARGET_ID)).toBeDefined();
    expect(spaces.getState().entries.some((entry) => entry.id === TARGET_ID)).toBe(false);
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(queryCommand(embeddedNode(DRAWN_B), /Open Resource/)).not.toBeNull(),
    );
    const placedB = () =>
      spaces
        .entry(TARGET_ID)
        ?.session.getState()
        .working.document.maps?.find((m) => m.id === SELECTED_MAP_ID)?.positions;
    // Storage ends an Edge in Overview, so its removal asks first (UI-85), and
    // Escape keeps it.
    fireEvent.keyDown(embeddedNode(DRAWN_B), { key: 'Delete', bubbles: true });
    const question = await screen.findByRole('alertdialog', {
      name: 'Remove “Storage” from “Collection 1”?',
    });
    expect(
      within(within(question).getByRole('region', { name: 'Graphs that lose Edges' })).getByText(
        'Overview',
      ),
    ).toBeVisible();
    expect(placedB()).toHaveProperty(DRAWN_B);
    fireEvent.keyDown(question, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(placedB()).toHaveProperty(DRAWN_B);
    fireEvent.keyDown(embeddedNode(DRAWN_B), { key: 'Delete', bubbles: true });
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Remove from Map',
      }),
    );
    await waitFor(() => expect(placedB()).not.toHaveProperty(DRAWN_B));
    expect(
      spaces
        .entry(TARGET_ID)
        ?.session.getState()
        .working.document.maps?.find((m) => m.id === SELECTED_MAP_ID)?.positions,
    ).not.toHaveProperty(DRAWN_B);
    expect(
      initial.session
        .getState()
        .working.resources.some((resource) => resource.id === SPACE_RESOURCE_ID),
    ).toBe(true);
  });

  it('returns the caret to the drawn node on Escape, and to a live element once Remove from Map takes it', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, value, target].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const initial = await spaces.open(HOME_ID);
    render(withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />));
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_B)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() =>
      expect(queryCommand(embeddedNode(DRAWN_B), /Open Resource/)).not.toBeNull(),
    );
    const placedB = () =>
      spaces
        .entry(TARGET_ID)
        ?.session.getState()
        .working.document.maps?.find((m) => m.id === SELECTED_MAP_ID)?.positions;

    act(() => {
      embeddedNode(DRAWN_B).focus();
    });
    fireEvent.keyDown(embeddedNode(DRAWN_B), { key: 'Delete', bubbles: true });
    fireEvent.keyDown(
      await screen.findByRole('alertdialog', { name: 'Remove “Storage” from “Collection 1”?' }),
      { key: 'Escape' },
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(embeddedNode(DRAWN_B)).toHaveFocus());

    fireEvent.keyDown(embeddedNode(DRAWN_B), { key: 'Delete', bubbles: true });
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Remove from Map',
      }),
    );
    await waitFor(() => expect(placedB()).not.toHaveProperty(DRAWN_B));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_B)).toBeNull());
    await waitFor(() => {
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement?.isConnected).toBe(true);
    });
  }, 10_000);

  it.each(['the actions menu', 'the Delete key'])(
    'returns the caret to the canvas when %s removes a Resource with no Edge from a drawn Map',
    async (route) => {
      const { spaces } = await mountOpenSpaces(
        home({
          title: 'Elsewhere',
          kind: 'space',
          content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
        }),
        {
          ...target,
          document: {
            ...target.document,
            maps: target.document.maps?.map((map) => ({
              ...map,
              graphs: map.graphs.map((graph) => ({ ...graph, edges: [] })),
            })),
          },
        },
      );
      await waitFor(() => expect(queryEmbeddedNode(DRAWN_B)).not.toBeNull());
      beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
      await waitFor(() =>
        expect(queryCommand(embeddedNode(DRAWN_B), /Open Resource/)).not.toBeNull(),
      );

      if (route === 'the Delete key') {
        act(() => {
          embeddedNode(DRAWN_B).focus();
        });
        fireEvent.keyDown(embeddedNode(DRAWN_B), { key: 'Delete' });
      } else {
        fireEvent.click(
          within(controlsOf(embeddedNode(DRAWN_B))).getByRole('button', {
            name: 'Actions for Resource Storage',
          }),
        );
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove from Map' }));
      }

      await waitFor(() => expect(queryEmbeddedNode(DRAWN_B)).toBeNull());
      expect(screen.queryByRole('alertdialog')).toBeNull();
      await waitFor(() => expect(canvasElement()).toHaveFocus());
      expect(
        spaces
          .entry(TARGET_ID)
          ?.session.getState()
          .working.document.maps?.find((map) => map.id === SELECTED_MAP_ID)?.positions,
      ).not.toHaveProperty(DRAWN_B);
    },
  );

  it('keeps a second-level Map inert while its containing Map is being edited', async () => {
    await mountNested();
    const nested = () => {
      const element = document.querySelector(
        `.react-flow__node[data-id="${embeddedNodeId(embeddedNodeId(SPACE_RESOURCE_ID, DRAWN_B), THIRD_RESOURCE_ID)}"]`,
      );
      if (!(element instanceof HTMLElement)) throw new Error('Nested Resource missing');
      return element;
    };
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() => expect(nested()).toBeTruthy());
    expect(queryCommand(nested(), /Edit Resource/)).toBeNull();
    expect(queryCommand(nested(), /Open Resource/)).toBeNull();
    expect(nested().querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-authoring',
      'false',
    );
    expect(queryCommand(embeddedNode(DRAWN_B), /Close Resource/)).not.toBeNull();
    expect(queryCommand(embeddedNode(DRAWN_B), /Open Resource/)).toBeNull();
  });

  /** The selected Map of a Space's working state, by id. */
  const workingMap = (spaces: OpenSpaces, spaceId: UUID, mapId: UUID) =>
    spaces
      .entry(spaceId)
      ?.session.getState()
      .working.document.maps?.find((candidate) => candidate.id === mapId);

  it('moves, closes and reopens a Space Resource inside an authoring drawn Map', async () => {
    const spaces = await mountNested();
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_B)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() => expect(embeddedNode(DRAWN_B).classList).toContain('draggable'));

    fireEvent.click(embeddedNode(DRAWN_B));
    fireEvent.keyDown(embeddedNode(DRAWN_B), { key: 'ArrowRight' });
    await waitFor(() =>
      expect(workingMap(spaces, TARGET_ID, SELECTED_MAP_ID)?.positions[DRAWN_B]?.x).toBeGreaterThan(
        264,
      ),
    );

    fireEvent.click(
      within(controlsOf(embeddedNode(DRAWN_B))).getByRole('button', { name: /^Close Resource/ }),
    );
    await waitFor(() =>
      expect(workingMap(spaces, TARGET_ID, SELECTED_MAP_ID)?.positions[DRAWN_B]?.content).toEqual({
        open: false,
      }),
    );
    fireEvent.click(
      within(controlsOf(embeddedNode(DRAWN_B))).getByRole('button', { name: /^Open Resource/ }),
    );
    await waitFor(() =>
      expect(workingMap(spaces, TARGET_ID, SELECTED_MAP_ID)?.positions[DRAWN_B]?.content).toEqual({
        open: true,
      }),
    );
    expect(workingMap(spaces, HOME_ID, HOME_MAP_ID)?.positions[SPACE_RESOURCE_ID]).toMatchObject({
      x: 600,
      y: 20,
    });
  });

  it('enters from a drawn Map’s rail with the drawn Space as Opener', async () => {
    const spaces = await mountNested();
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_B)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    fireEvent.click(
      within(controlsOf(embeddedNode(DRAWN_B))).getByRole('button', {
        name: 'Actions for Resource Deeper',
      }),
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Enter' }));

    await waitFor(() => expect(spaces.getState().activeSpaceId).toBe(THIRD_ID));
    expect(spaces.opener(THIRD_ID)?.spaceId).toBe(TARGET_ID);
  });

  it('begins title editing with F2 in the drawing whose Resource is selected', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    await mount(value);
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await waitFor(() => expect(embeddedNode(DRAWN_A).classList).toContain('draggable'));
    fireEvent.click(embeddedNode(DRAWN_A));
    fireEvent.keyDown(embeddedNode(DRAWN_A), { key: 'F2' });

    const editor = await screen.findByRole('textbox', { name: 'Resource title' });
    expect(editor).toHaveValue('Intake');
    expect(editor.closest('.react-flow__node')?.getAttribute('data-id')).toBe(
      embeddedNodeId(SPACE_RESOURCE_ID, DRAWN_A),
    );
  });

  it('names a drawn Space in its notice and leaves the canvas’s own Space’s unprefixed', async () => {
    const { spaces } = await mountOpenSpaces(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    // The shown Space is authored only under the Claim Edit takes.
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    fireEvent.click(
      within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByTestId('space-resource-map'),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const drawnEditor = await screen.findByRole('textbox', { name: 'Map name' });
    fireEvent.change(drawnEditor, { target: { value: '' } });
    fireEvent.keyDown(drawnEditor, { key: 'Enter' });
    await screen.findByRole('button', { name: 'Dismiss: Architecture: Map unchanged' });
    fireEvent.keyDown(drawnEditor, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Map name' })).toBeNull());

    // Refused through a spy on the canvas's own Space Authoring, the way
    // `SpaceApp.test.tsx` refuses a Dock Map rename.
    const own = spaces.entry(HOME_ID);
    if (own === undefined) throw new Error('Home is not open');
    const complete = own.app.authoring.complete;
    vi.spyOn(own.app.authoring, 'complete').mockImplementation((target, completion) =>
      completion.kind === 'renamed-map'
        ? { kind: 'refused', refusal: { code: 'map-not-found' } }
        : complete(target, completion),
    );
    await beginRename('selected-canvas');
    const ownEditor = await screen.findByRole('textbox', { name: 'Map name' });
    fireEvent.change(ownEditor, { target: { value: 'Renamed' } });
    fireEvent.keyDown(ownEditor, { key: 'Enter' });

    await screen.findByRole('button', { name: 'Dismiss: Map unchanged' });
    expect(
      screen.getByRole('button', { name: 'Dismiss: Architecture: Map unchanged' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dismiss: Home: Map unchanged' })).toBeNull();
  });

  it('forgets what a Closed Space Resource read, so reopening embeds nothing it held', async () => {
    const thirdId = uuidSchema.parse('00000000-0000-4000-8000-000000000040');
    const thirdMap = uuidSchema.parse('00000000-0000-4000-8000-000000000041');
    const thirdGraph = uuidSchema.parse('00000000-0000-4000-8000-000000000042');
    const thirdResource = uuidSchema.parse('00000000-0000-4000-8000-000000000043');
    const third = spaceSnapshotSchema.parse({
      id: thirdId,
      document: {
        version: 1,
        title: 'Nested target',
        defaultMap: thirdMap,
        maps: [
          {
            id: thirdMap,
            title: 'Nested Map',
            kind: 'positioned',
            positions: { [thirdResource]: { x: 0, y: 0 } },
            graphs: [{ id: thirdGraph, title: 'Nested Graph', edges: [] }],
          },
        ],
      },
      resources: [
        {
          id: thirdResource,
          document: {
            title: 'Nested content',
            kind: 'markdown',
            content: { url: EMPTY_ASSET_REF },
          },
        },
      ],
    });
    const nestedTarget = spaceSnapshotSchema.parse({
      ...target,
      resources: target.resources.map((resource) =>
        resource.id === DRAWN_B
          ? {
              ...resource,
              document: {
                title: 'Deeper',
                kind: 'space',
                content: { spaceId: thirdId, map: thirdMap, graph: thirdGraph },
              },
            }
          : resource,
      ),
      document: {
        ...target.document,
        maps: target.document.maps?.map((m) =>
          m.id !== SELECTED_MAP_ID
            ? m
            : {
                ...m,
                positions: {
                  ...m.positions,
                  [DRAWN_B]: {
                    x: 264,
                    y: 0,
                    content: { open: true },
                    size: { width: 700, height: 500 },
                  },
                },
              },
        ),
      },
    });
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, value, nestedTarget, third].map((snapshot) => ({
        snapshot,
        revision: 0n,
        exportedRevision: null,
      })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const initial = await spaces.open(HOME_ID);
    render(withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />));
    await waitFor(() => expect(spaces.entry(thirdId)).not.toBeUndefined());

    const targetHold = await spaces.hold(TARGET_ID);
    // Close the containing Space Resource while the nested one is still Open, so
    // the read it leaves behind describes a Map that is about to change.
    act(() => {
      initial.app.authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: SPACE_RESOURCE_ID,
        content: { open: false },
      });
    });
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).toBeNull());
    const targetEntry = spaces.entry(TARGET_ID);
    if (targetEntry === undefined) throw new Error('the target is not open');
    act(() => {
      targetEntry.app.authoring.complete(
        { kind: 'drawn', mapId: SELECTED_MAP_ID, graphId: null },
        {
          kind: 'changed-map-content',
          resourceId: DRAWN_B,
          content: { open: false },
        },
      );
    });
    await waitFor(() => expect(spaces.entry(thirdId)).toBeUndefined());

    act(() => {
      initial.app.authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: SPACE_RESOURCE_ID,
        content: { open: true },
      });
    });
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    for (let settle = 0; settle < 4; settle += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(spaces.entry(thirdId)).toBeUndefined();
    await act(async () => {
      await targetHold.release();
    });
  }, 20000);

  it('stops embedding a Space Resource whose Map is already on the containing path', async () => {
    // Home embeds the target, and the target embeds Home back. Neither Resource is
    // a self-reference, so single-Space intake accepts both (`validate.ts` only
    // refuses `resource.spaceId === space.id`); nothing but this guard stops the
    // pair nesting one level deeper on every commit.
    const mutualTarget = spaceSnapshotSchema.parse({
      ...target,
      resources: target.resources.map((resource) =>
        resource.id === DRAWN_B
          ? {
              ...resource,
              document: {
                title: 'Back to Home',
                kind: 'space',
                content: { spaceId: HOME_ID, map: HOME_MAP_ID, graph: HOME_GRAPH_ID },
              },
            }
          : resource,
      ),
      document: {
        ...target.document,
        maps: target.document.maps?.map((m) =>
          m.id !== SELECTED_MAP_ID
            ? m
            : {
                ...m,
                positions: {
                  ...m.positions,
                  [DRAWN_B]: {
                    x: 264,
                    y: 0,
                    content: { open: true },
                    size: { width: 700, height: 500 },
                  },
                },
              },
        ),
      },
    });
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, value, mutualTarget].map((snapshot) => ({
        snapshot,
        revision: 0n,
        exportedRevision: null,
      })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const initial = await spaces.open(HOME_ID);
    render(withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />));
    const query = (id: string): Element | null =>
      document.querySelector(`.react-flow__node[data-id="${id}"]`);
    // The canvas Map is already on the path, so the return to Home is closed.
    const returned = embeddedNodeId(embeddedNodeId(SPACE_RESOURCE_ID, DRAWN_B), SPACE_RESOURCE_ID);
    // No further crossing can be drawn beneath that closed window.
    const repeated = embeddedNodeId(returned, DRAWN_A);
    for (let settle = 0; settle < 12; settle += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(query(embeddedNodeId(SPACE_RESOURCE_ID, DRAWN_B))).not.toBeNull();
    expect(query(returned)).toBeNull();
    expect(query(repeated)).toBeNull();
  }, 20000);

  it('edits the target through the Open Resource without changing the containing Space', async () => {
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, value, target].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const initial = await spaces.open(HOME_ID);
    render(withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />));
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await beginEmbeddedEdit();
    await waitFor(() =>
      expect(
        spaces
          .entry(TARGET_ID)
          ?.session.getState()
          .working.document.maps?.find((m) => m.id === SELECTED_MAP_ID)?.positions[DRAWN_A]
          ?.content,
      ).toEqual({ open: true }),
    );
    expect(initial.session.getState().working).toEqual(value);
    expect(spaces.getState().activeSpaceId).toBe(HOME_ID);
  });

  /**
   * The Resource's selection, and not the target's own.
   *
   * `Collection 2` is the target Space's `defaultMap` and holds
   * `Elsewhere entirely`; the Resource selects `Collection 1`. Asserting the
   * absence beside the presence is what makes this a statement about *whose*
   * selection was read rather than about whether anything was drawn.
   */
  it('draws the Map the Resource selects, not the target own default', async () => {
    await mount(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );

    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    expect(queryEmbeddedNode(DRAWN_B)).not.toBeNull();
    expect(queryEmbeddedNode(UNPLACED)).toBeNull();
    expect(screen.getByText('Intake')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Elsewhere entirely' })).toBeNull();
  });

  /**
   * The canvas hands React Flow the table with the embedded Edge type in it.
   *
   * React Flow draws a type its table lacks with its default curve and names the
   * fallback in the Edge's class, so the class is what tells the routed Edge from
   * the fallback here. `embedded-map.test.ts` ('registers every Edge type it mints
   * in the canvas table, drawn as the routed Edge') holds that the registration
   * draws that type with `RoutedEdge`; this holds that `SpaceCanvas` spends it.
   */
  it('draws an embedded Edge with the type the embedding registers', async () => {
    await mount(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );

    const embeddedEdges = () => [
      ...document.querySelectorAll(`.react-flow__edge[data-id^="${SPACE_RESOURCE_ID}:"]`),
    ];
    await waitFor(() => expect(embeddedEdges()).toHaveLength(1));
    const edges = embeddedEdges();
    expect(edges[0]).toHaveClass(`react-flow__edge-${EMBEDDED_EDGE_TYPE}`);
    expect(edges[0]).not.toHaveClass('react-flow__edge-default');
  });

  /**
   * The containing Map owns the Space Resource's rect and the target Space owns
   * everything inside it, so a child is parented to the Resource and confined to
   * it — which is React Flow's own nesting contract and what makes moving the
   * Space Resource move the view with it.
   */
  /**
   * A Reference to a Space Resource embeds its Target, whose plugin embeds the
   * Map it selects (ADR 0070, ADR 0142): the Map is drawn in the Reference's
   * rect, and nothing authors it — no chooser, no Edit, no command on a Resource
   * drawn inside it.
   */
  it('draws the Map a Reference to a Space Resource shows, offering no authoring of it', async () => {
    const referenceId = uuidSchema.parse('00000000-0000-4000-8000-0000000000e1');
    const value = home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    });
    await mount(
      spaceSnapshotSchema.parse({
        ...value,
        document: {
          ...value.document,
          maps: value.document.maps?.map((m) => ({
            ...m,
            positions: {
              ...m.positions,
              [SPACE_RESOURCE_ID]: { x: 600, y: 20, content: { open: false } },
              [referenceId]: {
                x: 10,
                y: 600,
                content: { open: true },
                size: { width: 700, height: 500 },
              },
            },
          })),
        },
        resources: [
          ...value.resources,
          {
            id: referenceId,
            document: {
              title: 'Elsewhere′',
              kind: 'reference',
              content: { target: SPACE_RESOURCE_ID },
            },
          },
        ],
      }),
    );

    await waitFor(() => expect(embeddedNodeOf(referenceId, DRAWN_A)).toBeTruthy());
    // The Space Resource itself is Closed and embeds nothing.
    expect(queryEmbeddedNode(DRAWN_A)).toBeNull();
    const reference = containingNode(referenceId);
    fireEvent.click(reference);
    await waitFor(() => expect(queryControlsOf(reference)).not.toBeNull());
    expect(queryCommand(reference, /^Edit Resource/)).toBeNull();
    expect(within(controlsOf(reference)).queryByTestId('space-resource-map')).toBeNull();
    const drawn = embeddedNodeOf(referenceId, DRAWN_A);
    expect(drawn.classList).not.toContain('draggable');
    expect(queryCommand(drawn, /Open Resource/)).toBeNull();
  });

  it('parents the drawn Resources to the Space Resource', async () => {
    await mount(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );

    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    await act(async () => {
      await Promise.resolve();
    });
    // React Flow renders a child as a sibling of its parent and offsets it by
    // the parent origin, so the parenting is read off the store rather than off
    // the DOM tree. The embedded Resource offers its own Space’s authoring rail.
    const drawn = embeddedNode(DRAWN_A);
    expect(within(controlsOf(drawn)).getByRole('button', { name: /Open Resource/ })).toBeTruthy();
    // Portal Edit publishes the same connection authoring the host canvas does:
    // `connectionAuthoringEnabled: true` and the eight labelled handles
    // (ADR 0087).
    expect(drawn.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-authoring',
      'true',
    );
    const handles = [...drawn.querySelectorAll('.rf-resource-node__authoring-handle')];
    expect(handles).toHaveLength(8);
    expect(
      handles.every((handle) =>
        /^Connect (from|to) /.test(handle.getAttribute('aria-label') ?? ''),
      ),
    ).toBe(true);
  });

  /**
   * The one state that draws no view.
   *
   * A Space Resource selects a Map from the moment it exists (ADR 0079), so a
   * pair resolving to nothing means the Map it names was
   * deleted out from under it. The Resource has neither failed nor is it waiting:
   * its target read, so both selectors are drawn over the Maps that do
   * exist, and the only missing entity is the one it points at.
   */
  it('draws no view for a Resource whose selected Map the target no longer holds', async () => {
    await mount(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: DELETED_MAP_ID, graph: DELETED_GRAPH_ID },
      }),
    );

    await waitFor(() => expect(containingNode(SPACE_RESOURCE_ID)).toBeTruthy());
    expect(
      within(controlsOf(containingNode(SPACE_RESOURCE_ID))).getByTestId('space-resource-map'),
    ).toBeTruthy();
    expect(queryEmbeddedNode(DRAWN_A)).toBeNull();
    expect(queryEmbeddedNode(UNPLACED)).toBeNull();
  });

  /**
   * Home over two Spaces the backend does not hold, and one it does.
   *
   * The unreadable pair is what separates a failure *per target* from one
   * sentence for the whole canvas; the third Resource starts Closed so its
   * successful read happens after both refusals, on a press the author makes.
   */
  const unreadable = (): SpaceSnapshot =>
    spaceSnapshotSchema.parse({
      id: HOME_ID,
      document: {
        version: 1,
        title: 'Home',
        maps: [
          {
            id: HOME_MAP_ID,
            title: 'Map 1',
            kind: 'positioned',
            positions: {
              [HOME_RESOURCE_ID]: { x: 10, y: 20 },
              [GONE_A_RESOURCE_ID]: {
                x: 600,
                y: 20,
                content: { open: true },
                size: { width: 700, height: 500 },
              },
              [GONE_B_RESOURCE_ID]: {
                x: 1400,
                y: 20,
                content: { open: true },
                size: { width: 700, height: 500 },
              },
              [SPACE_RESOURCE_ID]: { x: 2200, y: 20 },
            },
            graphs: [{ id: HOME_GRAPH_ID, title: 'Graph 1', edges: [] }],
          },
        ],
        defaultMap: HOME_MAP_ID,
      },
      resources: [
        {
          id: HOME_RESOURCE_ID,
          document: { title: 'Start here', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
        },
        {
          id: GONE_A_RESOURCE_ID,
          document: {
            // Two Title Lines, so the sentence below is read for the name
            // it names the Resource by rather than for the whole Title (ADR 0083).
            title: 'First gone\nA Space that left',
            kind: 'space',
            content: { spaceId: GONE_A_ID, map: GONE_MAP_ID, graph: GONE_GRAPH_ID },
          },
        },
        {
          id: GONE_B_RESOURCE_ID,
          document: {
            title: 'Second gone',
            kind: 'space',
            content: { spaceId: GONE_B_ID, map: GONE_MAP_ID, graph: GONE_GRAPH_ID },
          },
        },
        {
          id: SPACE_RESOURCE_ID,
          document: {
            title: 'Elsewhere',
            kind: 'space',
            content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
          },
        },
      ],
    });

  /**
   * A failed read belongs to the embedding that asked for it.
   *
   * One string for the whole canvas would break both: only one of two
   * unreadable targets would ever be announced, the sentence would name neither
   * Resource, and a third Resource opening successfully would erase whichever
   * one was on screen.
   */
  it('names each target it could not read and keeps one failure clear of another', async () => {
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, unreadable(), target].map((snapshot) => ({
        snapshot,
        revision: 0n,
        exportedRevision: null,
      })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const initial = await spaces.open(HOME_ID);
    render(withTestAssets(<OpenSpacesApplication spaces={spaces} initial={initial} />));
    const first = await screen.findByText(new RegExp(GONE_A_ID));
    expect(first.textContent).toContain('First gone:');
    // The Resource's name and no more of its Title: this is one sentence, and a
    // line break inside it would draw as a broken-looking label.
    expect(first.textContent).not.toContain('A Space that left');
    expect((await screen.findByText(new RegExp(GONE_B_ID))).textContent).toContain('Second gone');

    act(() => {
      initial.app.authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: SPACE_RESOURCE_ID,
        content: { open: true },
      });
    });
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    expect(screen.queryByText(new RegExp(GONE_A_ID))).not.toBeNull();
    expect(screen.queryByText(new RegExp(GONE_B_ID))).not.toBeNull();
  });

  /**
   * A target that cannot be read is asked once.
   *
   * The load effect re-runs whenever `embeddedRequests` changes identity, and
   * Open Spaces republishes its entries on every session change in every open
   * Space — so a claim released on failure would read an unreadable target
   * again on essentially every edit anywhere in the session, with no backoff.
   */
  it('asks a target it could not read once, whatever else changes in the session', async () => {
    const backend = new MemorySpaceBackend(
      META_ID,
      [meta, unreadable(), target].map((snapshot) => ({
        snapshot,
        revision: 0n,
        exportedRevision: null,
      })),
    );
    const spaces = createOpenSpaces({
      fullscreen: refusingFullscreen,
      presentations: unlinkedPresentations,
      backend,
      metaSpaceId: META_ID,
      metaSpaceTitle: meta.document.title,
      newId: newUuid,
      history: recordingHistory(),
    });
    const attempts: UUID[] = [];
    const counted: OpenSpaces = {
      ...spaces,
      hold: (spaceId) => {
        attempts.push(spaceId);
        return spaces.hold(spaceId);
      },
    };
    const initial = await spaces.open(HOME_ID);
    render(withTestAssets(<OpenSpacesApplication spaces={counted} initial={initial} />));
    await waitFor(() => expect(attempts).toEqual([GONE_A_ID, GONE_B_ID]));

    for (let edit = 0; edit < 5; edit += 1) {
      act(() => {
        initial.app.authoring.complete(CANVAS, {
          kind: 'edited-resource',
          resourceId: HOME_RESOURCE_ID,
          document: {
            title: `Start here ${edit}`,
            kind: 'markdown',
            content: { url: EMPTY_ASSET_REF },
          },
        });
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    expect(attempts).toEqual([GONE_A_ID, GONE_B_ID]);
  });
});

it('offers the full entity menu while editing a drawn Map and creates its Reference in that Space', async () => {
  const { spaces } = await mountOpenSpaces(
    home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    }),
  );
  await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
  expect(queryCommand(embeddedNode(DRAWN_A), 'Actions for Resource Intake')).toBeNull();
  beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
  fireEvent.click(
    within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', {
      name: 'Actions for Resource Intake',
    }),
  );
  expect(screen.getByRole('menuitem', { name: 'Create Reference' })).toBeInTheDocument();
  expect(screen.getByRole('menuitem', { name: 'Remove from Map' })).toBeInTheDocument();
  expect(screen.getByRole('menuitem', { name: 'Delete from Space' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Create Reference' }));
  await waitFor(() => {
    const references = spaces
      .entry(TARGET_ID)
      ?.session.getState()
      .working.resources.filter(({ document }) => document.kind === 'reference');
    expect(references).toHaveLength(1);
    expect(references?.[0]?.document).toMatchObject({
      kind: 'reference',
      content: { target: DRAWN_A },
    });
  });
  expect(
    spaces
      .entry(HOME_ID)
      ?.session.getState()
      .working.resources.some(({ document }) => document.kind === 'reference'),
  ).toBe(false);
});

it.each(['Cancel', 'Escape'])(
  'returns focus to Actions in the drawn Map after %s on Delete from Space',
  async (answer) => {
    await mountOpenSpaces(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    const trigger = () =>
      within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', {
        name: 'Actions for Resource Intake',
      });
    fireEvent.click(trigger());
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete from Space' }));
    const question = await screen.findByRole('alertdialog');
    if (answer === 'Escape') fireEvent.keyDown(question, { key: 'Escape' });
    else fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger()).toHaveFocus());
  },
);

it('asks before Remove from Map takes an Edge endpoint from a drawn Map, and removes it there only', async () => {
  const { spaces } = await mountOpenSpaces(
    home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    }),
  );
  const drawnMap = () =>
    spaces
      .entry(TARGET_ID)
      ?.session.getState()
      .working.document.maps?.find((candidate) => candidate.id === SELECTED_MAP_ID);
  await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
  beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
  const trigger = () =>
    within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', {
      name: 'Actions for Resource Intake',
    });
  fireEvent.click(trigger());
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove from Map' }));

  const question = await screen.findByRole('alertdialog', {
    name: 'Remove “Intake” from “Collection 1”?',
  });
  expect(question).toHaveTextContent(
    'Removes “Intake” from this Map and deletes its Edges in each Graph listed. It stays in the Space.',
  );
  expect(drawnMap()?.positions).toHaveProperty(DRAWN_A);
  fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  await waitFor(() => expect(trigger()).toHaveFocus());
  expect(drawnMap()?.graphs[0]?.edges).toEqual([{ from: DRAWN_A, to: DRAWN_B }]);

  fireEvent.click(trigger());
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove from Map' }));
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove from Map' }),
  );
  await waitFor(() => expect(drawnMap()?.positions).not.toHaveProperty(DRAWN_A));
  expect(drawnMap()?.positions).toHaveProperty(DRAWN_B);
  expect(drawnMap()?.graphs[0]?.edges).toEqual([]);
  expect(
    spaces
      .entry(TARGET_ID)
      ?.session.getState()
      .working.resources.some(({ id }) => id === DRAWN_A),
  ).toBe(true);
});

it('removes the Resources selected together in one of two drawings of a Map, leaving Home alone', async () => {
  const { spaces } = await mountOpenSpaces(twoDrawingsOfTarget());
  await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
  const homeBefore = spaces.entry(HOME_ID)?.session.getState().working;
  beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
  await waitFor(() => expect(queryControlsOf(embeddedNode(DRAWN_A))).not.toBeNull());
  fireEvent.keyDown(document, { key: 'Meta', metaKey: true });
  fireEvent.click(embeddedNode(DRAWN_B), { metaKey: true });
  fireEvent.keyUp(document, { key: 'Meta' });
  const selected = () =>
    [...document.querySelectorAll('.react-flow__node.selected')].map((node) =>
      node.getAttribute('data-id'),
    );
  await waitFor(() =>
    expect(selected()).toEqual(
      [DRAWN_A, DRAWN_B].map((id) => embeddedNodeId(SPACE_RESOURCE_ID, id)),
    ),
  );
  fireEvent.keyDown(embeddedNode(DRAWN_A), { key: 'Delete' });

  const question = await screen.findByRole('alertdialog', {
    name: 'Remove 2 Resources from “Collection 1”?',
  });
  fireEvent.click(within(question).getByRole('button', { name: 'Remove from Map' }));
  await waitFor(() =>
    expect(
      spaces
        .entry(TARGET_ID)
        ?.session.getState()
        .working.document.maps?.find((candidate) => candidate.id === SELECTED_MAP_ID)?.positions,
    ).toEqual({}),
  );
  expect(spaces.entry(HOME_ID)?.session.getState().working).toBe(homeBefore);
  await waitFor(() => expect(document.querySelector('.react-flow')).toHaveFocus());
});

it('selects and deletes an embedded Edge, then Connect offers only that drawn Map', async () => {
  const { spaces } = await mountOpenSpaces(
    home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    }),
  );
  await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
  expect(screen.queryByRole('button', { name: 'Delete Edge Intake → Storage' })).toBeNull();
  beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
  const edge = await screen.findByLabelText('Edge from Intake to Storage in Overview');
  fireEvent.click(edge);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Edge Intake → Storage' }));
  const confirmation = await screen.findByRole('alertdialog', {
    name: 'Delete Edge Intake → Storage?',
  });
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Delete Edge' }));
  await waitFor(() =>
    expect(screen.queryByLabelText('Edge from Intake to Storage in Overview')).toBeNull(),
  );
  fireEvent.click(
    within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', {
      name: 'Actions for Resource Intake',
    }),
  );
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Connect to Resource' }));
  const choices = await screen.findByRole('dialog', { name: 'Connect Resource Intake' });
  expect(
    within(choices)
      .getAllByRole('button', { name: /^Connect to / })
      .map((button) => button.getAttribute('aria-label')),
  ).toEqual(['Connect to Storage', 'Connect to a new Resource']);
  fireEvent.click(within(choices).getByRole('button', { name: 'Connect to Storage' }));
  await screen.findByRole('button', { name: 'Delete Edge Intake → Storage' });
  expect(
    spaces
      .entry(TARGET_ID)
      ?.session.getState()
      .working.document.maps?.find((candidate) => candidate.id === SELECTED_MAP_ID)?.graphs[0]
      ?.edges,
  ).toEqual([{ from: DRAWN_A, to: DRAWN_B }]);
  expect(
    spaces.entry(HOME_ID)?.session.getState().working.document.maps?.[0]?.graphs[0]?.edges,
  ).toEqual([]);
});

function twoDrawingsOfTarget() {
  const spaceResource: ResourceDocument = {
    title: 'Elsewhere',
    kind: 'space',
    content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
  };
  const value = home(spaceResource);
  return {
    ...value,
    resources: value.resources.map((resource) =>
      resource.id === HOME_RESOURCE_ID ? { ...resource, document: spaceResource } : resource,
    ),
    document: {
      ...value.document,
      maps: value.document.maps?.map((m) => ({
        ...m,
        positions: {
          ...m.positions,
          [HOME_RESOURCE_ID]: {
            x: 10,
            y: 20,
            content: { open: true },
            size: { width: 700, height: 500 },
          },
        },
      })),
    },
  };
}

/** Author the target in one of its two drawings, with that drawing's Edge selected. */
async function selectDrawnEdge(parentId: ResourceId) {
  const { spaces } = await mountOpenSpaces(twoDrawingsOfTarget());
  await waitFor(() => expect(embeddedNodeOf(parentId, DRAWN_A)).toBeTruthy());
  beginPortalEdit(containingNode(parentId));
  const edge = (await screen.findAllByLabelText('Edge from Intake to Storage in Overview')).find(
    (item) => item.getAttribute('data-id')?.includes(parentId),
  );
  if (!edge) throw new Error('Missing Edge in editing drawing');
  fireEvent.click(edge);
  const toolbar = await screen.findByRole('button', { name: 'Delete Edge Intake → Storage' });
  return {
    edge,
    spaces,
    edgesOfTarget: () =>
      spaces
        .entry(TARGET_ID)
        ?.session.getState()
        .working.document.maps?.find((candidate) => candidate.id === SELECTED_MAP_ID)?.graphs[0]
        ?.edges,
    /** Ask through `command`, from an opener that has gone by the time the question is answered. */
    ask: async (command: string) => {
      const opener = document.createElement('button');
      document.body.append(opener);
      opener.focus();
      if (command === 'toolbar') fireEvent.click(toolbar);
      else fireEvent.keyDown(edge, { key: command });
      const question = await screen.findByRole('alertdialog', {
        name: 'Delete Edge Intake → Storage?',
      });
      opener.remove();
      return question;
    },
  };
}

describe.each([
  ['first', SPACE_RESOURCE_ID, HOME_RESOURCE_ID],
  ['second', HOME_RESOURCE_ID, SPACE_RESOURCE_ID],
] as const)('deleting an Edge from the %s of two drawings of one Map', (_, parentId, siblingId) => {
  it.each(['Delete', 'Backspace', 'toolbar'])(
    'asks through %s, then returns the caret within that drawing',
    async (command) => {
      const { edge, edgesOfTarget, ask } = await selectDrawnEdge(parentId);

      fireEvent.click(within(await ask(command)).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(edge).toHaveFocus());
      expect(edgesOfTarget()).toEqual([{ from: DRAWN_A, to: DRAWN_B }]);

      const question = await ask(command);
      // What is selected while the question stands changes nothing it names.
      fireEvent.click(embeddedNodeOf(parentId, DRAWN_B));
      fireEvent.click(within(question).getByRole('button', { name: 'Delete Edge' }));
      await waitFor(() => expect(embeddedNodeOf(parentId, DRAWN_A)).toHaveFocus());
      expect(edgesOfTarget()).toEqual([]);
    },
  );

  it('returns the caret to the canvas, not the sibling, when its drawing leaves the Map', async () => {
    const { spaces, ask } = await selectDrawnEdge(parentId);
    const question = await ask('Delete');
    const session = spaces.entry(HOME_ID)?.session;
    if (session === undefined) throw new Error('Home is not open');
    const { working } = session.getState();
    act(() =>
      session.submit({
        ...working,
        document: {
          ...working.document,
          maps: (working.document.maps ?? []).map((authored) => ({
            ...authored,
            positions: Object.fromEntries(
              Object.entries(authored.positions).filter(([id]) => id !== parentId),
            ),
          })),
        },
      }),
    );
    await waitFor(() => expect(() => embeddedNodeOf(parentId, DRAWN_A)).toThrow());
    fireEvent.click(within(question).getByRole('button', { name: 'Delete Edge' }));

    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(embeddedNodeOf(siblingId, DRAWN_A)).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('.react-flow')).toHaveFocus());
  });

  it.each(['Delete', 'Backspace', 'toolbar'])(
    'refuses through %s an Edge that has left its Graph, keeping the same Edge in another Graph',
    async (command) => {
      const { spaces, ask } = await selectDrawnEdge(parentId);
      const question = await ask(command);
      const session = spaces.entry(TARGET_ID)?.session;
      if (session === undefined) throw new Error('The target is not open');
      const { working } = session.getState();
      act(() =>
        session.submit({
          ...working,
          document: {
            ...working.document,
            maps: (working.document.maps ?? []).map((authored) =>
              authored.id !== SELECTED_MAP_ID
                ? authored
                : {
                    ...authored,
                    graphs: [
                      ...authored.graphs.map((graph) => ({ ...graph, edges: [] })),
                      { id: newUuid(), title: 'Moved', edges: [{ from: DRAWN_A, to: DRAWN_B }] },
                    ],
                  },
            ),
          },
        }),
      );
      const before = session.getState().working;
      fireEvent.click(within(question).getByRole('button', { name: 'Delete Edge' }));

      await waitFor(() => expect(question).not.toBeInTheDocument());
      expect(session.getState().working).toBe(before);
      await waitFor(() => expect(embeddedNodeOf(parentId, DRAWN_A)).toHaveFocus());
    },
  );
});

it('reports and dismisses a drawn Space Resource menu clipboard refusal', async () => {
  const previousClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
  });
  try {
    await mountOpenSpaces(
      home({
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
      }),
    );
    await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
    beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
    fireEvent.click(
      within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', {
        name: 'Actions for Resource Intake',
      }),
    );
    fireEvent.click(
      screen.getByRole('menuitem', {
        name: (name) => name.startsWith('Copy link to Resource') && !name.includes('Map'),
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Architecture: Link not copied');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss: Architecture: Link not copied' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  } finally {
    if (previousClipboard === undefined) Reflect.deleteProperty(navigator, 'clipboard');
    else Object.defineProperty(navigator, 'clipboard', previousClipboard);
  }
});

/** The drawn Space with Intake an Ur Resource, the one kind that takes a Shape (ADR 0121). */
const targetWithUrIntake: SpaceSnapshot = {
  ...target,
  resources: target.resources.map((resource) =>
    resource.id === DRAWN_A
      ? { id: DRAWN_A, document: { title: 'Intake', kind: 'ur', content: {} } }
      : resource,
  ),
};

it('offers no Shape choice on a Markdown Resource inside a drawn Map', async () => {
  await mountOpenSpaces(
    home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    }),
  );
  await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
  beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
  const controls = controlsOf(embeddedNode(DRAWN_A));
  expect(
    within(controls).getByRole('button', { name: 'Actions for Resource Intake' }),
  ).toBeVisible();
  expect(within(controls).queryByRole('button', { name: /^Shape/ })).toBeNull();
});

it('chooses a Shape inside a drawn Map, writing that Space’s Map and drawing it there', async () => {
  const { spaces } = await mountOpenSpaces(
    home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    }),
    targetWithUrIntake,
  );
  await waitFor(() => expect(queryEmbeddedNode(DRAWN_A)).not.toBeNull());
  beginPortalEdit(containingNode(SPACE_RESOURCE_ID));
  fireEvent.click(
    within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: 'Shape: Rectangle' }),
  );
  fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Diamond' }));

  await waitFor(() =>
    expect(
      spaces
        .entry(TARGET_ID)
        ?.session.getState()
        .working.document.maps?.find((candidate) => candidate.id === SELECTED_MAP_ID)?.positions[
        DRAWN_A
      ]?.content,
    ).toEqual({ shape: 'diamond' }),
  );
  expect(
    Object.values(
      spaces.entry(HOME_ID)?.session.getState().working.document.maps?.[0]?.positions ?? {},
    ).map((entry) => entry?.content),
    // The home Space keeps only the Space Resource's own Open: no Shape landed there.
  ).toEqual([undefined, { open: true }]);
  await waitFor(() =>
    expect(embeddedNode(DRAWN_A).querySelector('.canvas-resource')).toHaveAttribute(
      'data-resource-shape',
      'diamond',
    ),
  );
});

/** Home and the target both mounted, the target on screen and Home hidden before it. */
async function enterTargetFromHome() {
  const { session, spaces } = await mountOpenSpaces(
    home({
      title: 'Elsewhere',
      kind: 'space',
      content: { spaceId: TARGET_ID, map: SELECTED_MAP_ID, graph: SELECTED_GRAPH_ID },
    }),
  );
  await act(async () => {
    await spaces.enter(TARGET_ID, SELECTED_MAP_ID, SELECTED_GRAPH_ID, undefined, HOME_ID);
  });
  await waitFor(() => containingNode(DRAWN_A));
  const [homeCanvas, targetCanvas, ...others] = document.querySelectorAll('.react-flow');
  if (!(homeCanvas instanceof HTMLElement) || !(targetCanvas instanceof HTMLElement)) {
    throw new Error('both Spaces must be mounted');
  }
  expect(others).toEqual([]);
  expect(homeCanvas.closest('[hidden]')).not.toBeNull();
  expect(targetCanvas.closest('[hidden]')).toBeNull();
  return { session, spaces, homeCanvas, targetCanvas };
}

it('returns the caret within the Space showing, while the Space it was entered from stays mounted', async () => {
  const { targetCanvas } = await enterTargetFromHome();
  const intake = containingNode(DRAWN_A);

  const trigger = () =>
    within(controlsOf(intake)).getByRole('button', { name: 'Actions for Resource Intake' });
  fireEvent.click(trigger());
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove from Map' }));
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
  );
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  await waitFor(() => expect(trigger()).toHaveFocus());

  const edge = await waitFor(() => {
    const drawn = targetCanvas.querySelector('.react-flow__edge');
    if (!(drawn instanceof SVGElement)) throw new Error('the Edge is not drawn');
    return drawn;
  });
  fireEvent.click(edge);
  fireEvent.keyDown(edge, { key: 'Delete' });
  const question = await screen.findByRole('alertdialog', {
    name: 'Delete Edge Intake → Storage?',
  });
  fireEvent.click(within(question).getByRole('button', { name: 'Delete Edge' }));
  await waitFor(() => expect(intake).toHaveFocus());
});

it('returns focus to the canvas showing when Escape leaves an Edge, with another Space mounted', async () => {
  const { targetCanvas } = await enterTargetFromHome();
  const edge = await waitFor(() => {
    const drawn = targetCanvas.querySelector('.react-flow__edge[tabindex="0"]');
    if (!(drawn instanceof SVGElement)) throw new Error('the Edge is not drawn');
    return drawn;
  });
  act(() => {
    edge.focus();
  });
  expect(edge).toHaveFocus();

  fireEvent.keyDown(edge, { key: 'Escape' });

  await waitFor(() => expect(document.body).not.toHaveFocus());
  expect(targetCanvas).toHaveFocus();
});

it('returns focus to the first Space’s canvas after a deletion there, once switched back to it', async () => {
  const { session, spaces, homeCanvas, targetCanvas } = await enterTargetFromHome();
  await act(async () => {
    await spaces.switchTo(HOME_ID);
  });
  expect(homeCanvas.closest('[hidden]')).toBeNull();
  expect(targetCanvas.closest('[hidden]')).not.toBeNull();

  fireEvent.click(
    within(controlsOf(containingNode(HOME_RESOURCE_ID))).getByRole('button', {
      name: 'Actions for Resource Start here',
    }),
  );
  fireEvent.click(await screen.findByRole('menuitem', { name: /^Delete from Space/ }));
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete Resource' }),
  );

  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  await waitFor(() => expect(homeCanvas).toHaveFocus());
  expect(session.getState().working.resources.map(({ id }) => id)).toEqual([SPACE_RESOURCE_ID]);
});

it('returns focus to the canvas showing once a Remove from Map that asked is confirmed, with another Space mounted', async () => {
  const { spaces, targetCanvas } = await enterTargetFromHome();
  fireEvent.click(
    within(controlsOf(containingNode(DRAWN_A))).getByRole('button', {
      name: 'Actions for Resource Intake',
    }),
  );
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove from Map' }));
  const question = await screen.findByRole('alertdialog', {
    name: 'Remove “Intake” from “Collection 1”?',
  });
  fireEvent.click(within(question).getByRole('button', { name: 'Remove from Map' }));

  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  await waitFor(() => expect(targetCanvas).toHaveFocus());
  const drawnMap = spaces
    .entry(TARGET_ID)
    ?.session.getState()
    .working.document.maps?.find(({ id }) => id === SELECTED_MAP_ID);
  expect(Object.keys(drawnMap?.positions ?? {})).toEqual([DRAWN_B]);
});
