import {
  act,
  createEvent,
  fireEvent,
  screen,
  waitFor,
  within,
  type RenderResult,
} from '@testing-library/react';
import { useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { z } from 'zod';
import { ReactFlowProvider } from '@xyflow/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { spaceSnapshotSchema, uuidSchema, type ResourceId } from '@project/core';
import { MemorySpaceBackend, openSpaceSession } from '@project/persistence';
import { bareKindData, type ResourceFlowNode } from '@project/react-flow-adapter';
import { RESOURCE_DRAG_TYPE, SPACE_DRAG_TYPE } from '../src/components/ResourcesPopover';
import { SpaceCanvas } from '../src/components/SpaceCanvas';
import { composeApp } from '../src/compose-app';
import { RESOURCE_SIZE } from '../src/resource';
import type { ResourceResize } from '../src/render-adapter';
import { mountSettled } from './settled-mount';
import { fixtureFacts } from './render-adapter-fixtures';
import { stubResizeObserver } from './resize-observer';
import { canvasReading, holdCanvasPolicy, IDLE_PLACEMENT } from './map-surfaces';
import type { MapSurfacePolicy } from '../src/map-surface-policy';
import { textAsset } from './markdown-texts';
import { type PluginKind } from '@project/plugins/testing';
import {
  createSourceEditorDrawerStore,
  DrawerSourceEditor,
  SourceEditorDrawerProvider,
} from '@project/ui';

const RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const OTHER_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const REFERENCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000006');
const UR_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000007');
const SPACE_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000008');
const SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');

const snapshot = spaceSnapshotSchema.parse({
  id: SPACE_ID,
  document: {
    version: 1,
    title: 'Space',
    maps: [
      {
        id: MAP_ID,
        title: 'Map',
        kind: 'positioned',
        positions: {
          [RESOURCE_ID]: { x: 0, y: 0 },
          [OTHER_RESOURCE_ID]: { x: 300, y: 0 },
          [REFERENCE_ID]: { x: 600, y: 0 },
          [UR_ID]: { x: 900, y: 0 },
        },
        graphs: [{ id: GRAPH_ID, title: 'Graph', edges: [] }],
      },
    ],
    defaultMap: MAP_ID,
  },
  resources: [
    {
      id: RESOURCE_ID,
      document: { title: 'A', kind: 'markdown', content: { url: textAsset('A') } },
    },
    {
      id: OTHER_RESOURCE_ID,
      document: { title: 'B', kind: 'markdown', content: { url: textAsset('B') } },
    },
    {
      id: REFERENCE_ID,
      document: { title: 'A again', kind: 'reference', content: { target: SPACE_RESOURCE_ID } },
    },
    { id: UR_ID, document: { title: 'Gateway', kind: 'ur', content: {} } },
    {
      id: SPACE_RESOURCE_ID,
      document: {
        title: 'Architecture',
        kind: 'space',
        content: {
          spaceId: uuidSchema.parse('00000000-0000-4000-8000-000000000095'),
          map: uuidSchema.parse('00000000-0000-4000-8000-000000000097'),
          graph: uuidSchema.parse('00000000-0000-4000-8000-000000000096'),
        },
      },
    },
  ],
});

/**
 * `width`/`height` are declared for the same reason `projectResourceNodes` declares
 * them: React Flow keeps an unmeasured node hidden from the accessibility tree,
 * and a headless DOM measures nothing.
 */
const resourceNode = (
  title: string,
  id: typeof RESOURCE_ID = RESOURCE_ID,
  selected = false,
  kind: PluginKind = 'markdown',
): ResourceFlowNode => {
  const node = drawnNode(title, id, selected, kind);
  // A Markdown Resource is drawn by its plugin, from its content and Map content (ADR 0142).
  if (kind === 'markdown') {
    node.data = {
      ...node.data,
      ownContent: { url: textAsset(title) },
      mapContent: { open: false },
    };
  }
  return node;
};

/**
 * The Reference Resource, to a Space Resource: the application still draws it
 * and keeps its Open on the Map entry until resource-plugins issue 07, where a
 * Reference to a Resource a plugin draws keeps its Open in Map content.
 */
const spaceReferenceNode = (): ResourceFlowNode =>
  drawnNode('A again', REFERENCE_ID, false, 'reference');

/** A Resource node as the projection draws it, before any plugin's own data. */
const drawnNode = (
  title: string,
  id: typeof RESOURCE_ID,
  selected: boolean,
  kind: PluginKind,
): ResourceFlowNode => ({
  id,
  type: 'resource',
  position: { x: 0, y: 0 },
  width: RESOURCE_SIZE.width,
  height: RESOURCE_SIZE.height,
  selected,
  data: {
    shape: 'rectangle',
    resourceId: id,
    title,
    readOnly: false,
    ...bareKindData(kind),
    ...fixtureFacts(kind),
    selectedForAuthoring: false,
    activeGraphId: null,
    activeGraphColor: '#8a94a6',
    borderColor: null,
    receding: false,
  },
});

/** Markdown's Map content while it is Open. */
const OPEN_MAP_CONTENT = z.object({ open: z.literal(true) });

interface Harness {
  readonly view: RenderResult;
  /** The Resources the session's Map holds Open: what an Open Edit leaves behind. */
  readonly opened: () => readonly string[];
  readonly addResource: ReturnType<typeof vi.fn>;
  /** What an external Resource drop from the Resources list asked for. */
  readonly addExistingResource: ReturnType<typeof vi.fn>;
  /** What an external Space drop from the Resources list asked for. */
  readonly placeSpace: ReturnType<typeof vi.fn>;
  /** Re-render with Resource authoring on or off, everything else unchanged. */
  readonly setTitleEditing: (enabled: boolean) => void;
  /** Re-render with nothing changed at all, the way a parent's render does. */
  readonly rerender: () => void;
  /** Re-render over a different projection, the way a completed Edit does. */
  readonly setNodes: (next: ResourceFlowNode[]) => void;
  /** Every change React Flow proposed to the node array. */
  readonly nodesChanged: ReturnType<typeof vi.fn>;
  /** What the canvas told its parent about a live Resource title edit. */
  readonly titleEditingChanged: ReturnType<typeof vi.fn>;
  /** Re-render with the canvas's own surface held at `policy`. */
  readonly holdPolicy: (policy: MapSurfacePolicy) => void;
  /** Report whether a source edit's Claim is held. */
  readonly setSourceEditing: (editing: boolean) => void;
  /** What `P` asked to present from; only {@link RESOURCE_ID} is on the Active Graph. */
  readonly presentFrom: ReturnType<typeof vi.fn>;
  /** The Resource Full View shows, held the way `App` holds it. */
  readonly fullViewOf: () => string | null;
}

/**
 * The application's Editor Drawer, reduced to the editor of each source edit
 * the canvas hands it, drawn beside the canvas as `App` draws the drawer.
 */
function WithEditorDrawer({ children }: { readonly children: ReactNode }) {
  const [store] = useState(createSourceEditorDrawerStore);
  const edits = useSyncExternalStore(store.subscribe, store.edits);
  return (
    <SourceEditorDrawerProvider store={store}>
      {children}
      {edits.map((edit) => (
        <DrawerSourceEditor key={edit.id} {...edit.editor} />
      ))}
    </SourceEditorDrawerProvider>
  );
}

/** A SpaceCanvas whose title Edit always refuses, so a draft can be left unsettled. */
async function mountGraph(
  initialNodes: ResourceFlowNode[] = [resourceNode('A')],
  onSelectResource: (resourceId: string) => void = () => undefined,
  resourceResize: ResourceResize = {
    drawEditors: () => undefined,
    beginResize: () => undefined,
    previewResize: () => undefined,
    finishResize: () => undefined,
    cancelResize: () => undefined,
  },
  held: 'placed' | 'replacing' | 'nothing' = 'placed',
): Promise<Harness> {
  const addResource = vi.fn();
  const addExistingResource = vi.fn();
  const placeSpace = vi.fn();
  const titleEditingChanged = vi.fn();
  const nodesChanged = vi.fn();
  const presentFrom = vi.fn();
  const presentable = {
    canPresentFrom: (resourceId: typeof RESOURCE_ID) => resourceId === RESOURCE_ID,
    run: presentFrom,
  };
  // Full View is the composition's state, so the canvas reads it as it reads
  // any store, and an effect that ends it renders nothing from inside itself.
  let fullViewOf: ResourceId | null = null;
  const fullViewListeners = new Set<() => void>();
  const show = (resourceId: ResourceId | null): void => {
    fullViewOf = resourceId;
    for (const listener of [...fullViewListeners]) listener();
  };
  const subscribeFullView = (listener: () => void): (() => void) => {
    fullViewListeners.add(listener);
    return () => {
      fullViewListeners.delete(listener);
    };
  };
  const readFullView = (): ResourceId | null => fullViewOf;
  const FullViewOf = ({
    children,
  }: {
    readonly children: (resourceId: ResourceId | null) => ReactElement;
  }): ReactElement => children(useSyncExternalStore(subscribeFullView, readFullView, readFullView));
  let nodes = initialNodes;
  let titleEditing = true;
  let sourceEditing = false;
  const stored = { snapshot, revision: 0n, exportedRevision: null };
  const spaceSession = openSpaceSession(MemorySpaceBackend.asMeta(stored), stored);
  const { surface, commandOutcomes, deleteConfirmation } = composeApp({
    spaceSession,
  });
  const placement = {
    ...IDLE_PLACEMENT,
    createOnCanvas: addResource,
    dropExistingResource: addExistingResource,
    dropSpace: placeSpace,
  };
  const graph = () => (
    <WithEditorDrawer>
      <ReactFlowProvider>
        <FullViewOf>
          {(fullViewResourceId) => (
            <SpaceCanvas
              surface={surface}
              reading={canvasReading(surface, {
                // What the render adapter holds, and whether the Map's placement has
                // resolved into a projection: `replacing` holds the drawn Resources
                // while a replacement placement resolves, and `nothing` holds none.
                projection: held === 'nothing' ? null : { nodes, edges: [] },
                projected: held === 'placed' ? { nodes, edges: [] } : null,
                // `titleEditing` is the chrome rename `App` reports — the fact that
                // withdraws canvas authoring.
                facts: { editingChromeTitle: !titleEditing, editingSource: sourceEditing },
                changeNodes: nodesChanged,
                selectResource: onSelectResource,
                resourceResize,
                setEditingResourceTitle: titleEditingChanged,
              })}
              placement={placement}
              commandOutcomes={commandOutcomes}
              deleteConfirmation={deleteConfirmation}
              nameOnCreation={null}
              spaceSession={spaceSession}
              presentFrom={presentable}
              fullView={{ resourceId: fullViewResourceId, show }}
            />
          )}
        </FullViewOf>
      </ReactFlowProvider>
    </WithEditorDrawer>
  );
  const view = await mountSettled(graph());
  return {
    view,
    opened: () => {
      const { maps = [] } = spaceSession.getState().working.document;
      const positions = maps.find(({ id }) => id === MAP_ID)?.positions ?? {};
      // Open is a plugin's Map content, as Markdown's is (ADR 0142).
      return Object.entries(positions)
        .filter(
          ([, entry]) => entry !== undefined && OPEN_MAP_CONTENT.safeParse(entry.content).success,
        )
        .map(([resourceId]) => resourceId);
    },
    addResource,
    addExistingResource,
    placeSpace,
    titleEditingChanged,
    nodesChanged,
    setNodes: (next) => {
      nodes = next;
      view.rerender(graph());
    },
    setTitleEditing: (enabled) => {
      titleEditing = enabled;
      view.rerender(graph());
    },
    rerender: () => view.rerender(graph()),
    holdPolicy: (policy) => {
      holdCanvasPolicy(surface, policy);
      view.rerender(graph());
    },
    setSourceEditing: (editing) => {
      sourceEditing = editing;
      view.rerender(graph());
    },
    presentFrom,
    fullViewOf: () => fullViewOf,
  };
}

/**
 * By id, not by heading: half these tests run with the title editor open, and
 * then there is no heading to find — `getByRole` throws rather than falling back.
 */
function nodeOf(id: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (node === null) throw new Error(`No node is drawn for ${id}.`);
  return node;
}

/**
 * Leave the graph holding an open title editor on A that has just refused a
 * draft. B is there so the tests can ask what the refusal did to the rest of the
 * graph — A's own affordance is hidden while its title is being renamed.
 */
async function refuseTitleEdit(settle: 'enter' | 'blur' = 'enter'): Promise<Harness> {
  const harness = await mountGraph([
    resourceNode('A', RESOURCE_ID, true),
    resourceNode('B', OTHER_RESOURCE_ID),
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));
  const input = screen.getByRole('textbox', { name: 'Resource title' });
  fireEvent.change(input, { target: { value: '' } });
  if (settle === 'enter') fireEvent.keyDown(input, { key: 'Enter' });
  else fireEvent.blur(input);
  expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');
  return harness;
}

beforeAll(() => {
  stubResizeObserver();
});

afterAll(() => vi.unstubAllGlobals());

/**
 * Leaving a refused title must not open the Resource underneath, although the
 * click that blurs the field is also a click on the Resource. The field
 * contains its own events, while the Resource body keeps selection (ADR 0065).
 */
describe('a title Edit the graph refused', () => {
  it('does not open a Resource on the click that blurred it', async () => {
    const { opened } = await refuseTitleEdit('blur');

    fireEvent.click(nodeOf(RESOURCE_ID));

    expect(opened()).toEqual([]);
  });

  it('leaves the rest of the graph working', async () => {
    const { opened, setNodes } = await refuseTitleEdit('blur');
    // B's commands are drawn once B is the selected Resource (`ResourceNode`'s
    // `toolbarVisible`), so selection moves to B the way React Flow reports it.
    setNodes([resourceNode('A', RESOURCE_ID), resourceNode('B', OTHER_RESOURCE_ID, true)]);

    fireEvent.click(screen.getByRole('button', { name: 'Open Resource B' }));

    // The plugin reads its text to measure, then commits its Map content.
    await waitFor(() => expect(opened()).toEqual([OTHER_RESOURCE_ID]));
  });
});

/**
 * No pointer gesture on a Resource's body opens it (ADR 0036). A Resource centres its
 * title, so a body gesture and the title's rename want the same pixels; opening
 * belongs to the Resource's own control and the keyboard.
 */
describe('opening a Resource', () => {
  it.each([
    ['a single click', (node: HTMLElement) => fireEvent.click(node)],
    ['a double click', (node: HTMLElement) => fireEvent.doubleClick(node)],
  ])('does not happen on %s of the Resource body', async (_name, gesture) => {
    const { opened } = await mountGraph();

    gesture(nodeOf(RESOURCE_ID));

    expect(opened()).toEqual([]);
  });

  it('happens from the Resource affordance', async () => {
    const { opened } = await mountGraph([resourceNode('A', RESOURCE_ID, true)]);

    fireEvent.click(screen.getByRole('button', { name: 'Open Resource A' }));

    await waitFor(() => expect(opened()).toEqual([RESOURCE_ID]));
  });

  it('leaves the Title control free to rename without Opening the Resource', async () => {
    const { opened } = await mountGraph();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));

    expect(screen.getByRole('textbox', { name: 'Resource title' })).toHaveValue('A');
    expect(opened()).toEqual([]);
  });
});

/**
 * `F2` renames the *selected* Resource, so it must not fire while a control has
 * focus — the author is then working on that control, and the selection may
 * belong to another Resource entirely.
 *
 * A Resource's commands float in React Flow's `NodeToolbar`, drawn while that
 * Resource is the one selected (`ResourceNode`'s `toolbarVisible`), so the
 * control under the key here is one of the selected Resource's own commands.
 */
describe('F2 while a control has focus', () => {
  it('does not rename the selected Resource from one of its toolbar commands', async () => {
    await mountGraph([resourceNode('A', RESOURCE_ID, true), resourceNode('B', OTHER_RESOURCE_ID)]);

    fireEvent.keyDown(screen.getByRole('button', { name: 'Open Resource A' }), { key: 'F2' });

    expect(screen.queryByRole('textbox', { name: 'Resource title' })).not.toBeInTheDocument();
  });

  it('renames the selected Resource when the key is not typed into a control', async () => {
    await mountGraph([resourceNode('A', RESOURCE_ID, true), resourceNode('B', OTHER_RESOURCE_ID)]);

    fireEvent.keyDown(document.body, { key: 'F2' });

    expect(screen.getByRole('textbox', { name: 'Resource title' })).toHaveValue('A');
  });
});

/**
 * The Resource affordance is a real button in the tab order, revealed by
 * `:focus-visible`, so a keyboard author reaches it without a pointer. Its
 * activation keys are the same two the graph reads as "open this Resource", and the
 * graph's handler sits on the ancestor that sees them first. A handler that
 * opened the Resource for reading and called `preventDefault` would, in a
 * browser, also cancel the button's activation, leaving the button unusable by
 * the input it is there for — and its whole point is to open something the
 * plain open does not.
 *
 * Base UI's composite handles Space on keydown, while Enter retains native
 * click activation. jsdom supplies the former but not the latter.
 */
describe.each([
  ['Enter', 'Enter', 'native'],
  ['Space', ' ', 'composite'],
] as const)('%s on the focused Resource affordance', (_name, key, activation) => {
  it('opens the Resource once through the button rather than the graph', async () => {
    const { opened } = await mountGraph([resourceNode('A', RESOURCE_ID, true)]);
    const button = screen.getByRole('button', { name: 'Open Resource A' });
    act(() => {
      button.focus();
    });

    const defaultAllowed = fireEvent.keyDown(button, { key });
    if (activation === 'native') {
      // The graph's handler sees the key first; preventing its default would
      // cancel the click the browser activates the button with.
      expect(defaultAllowed).toBe(true);
      fireEvent.click(button);
    }

    await waitFor(() => expect(opened()).toEqual([RESOURCE_ID]));
  });
});

/**
 * Every kind's Open is its plugin's Map content (ADR 0142), a Reference
 * Resource's to a Space Resource included, so the canvas's Open key opens
 * none of them through the host.
 */
it.each(['Enter'])('leaves %s to the plugin on a focused Reference Resource', async (key) => {
  const { opened } = await mountGraph([spaceReferenceNode()]);

  const focusedReference = nodeOf(REFERENCE_ID);
  focusedReference.focus();
  fireEvent.keyDown(focusedReference, { key });

  expect(opened()).toEqual([]);
});

it.each(['Enter', ' '])('leaves %s to a `.nokey` region inside a Resource', async (key) => {
  const { opened } = await mountGraph([resourceNode('A')]);
  const region = document.createElement('div');
  region.className = 'nokey';
  region.tabIndex = 0;
  nodeOf(RESOURCE_ID).append(region);
  region.focus();

  fireEvent.keyDown(region, { key });

  expect(opened()).toEqual([]);
});

/**
 * The application keeps no Open for a Markdown Resource (ADR 0142): its Open
 * is its plugin's rail command, so the canvas leaves Enter and Shift+Enter alone.
 */
it.each([
  ['Enter', false],
  ['Enter', true],
] as const)('leaves %s (shift %s) alone on a Markdown Resource', async (key, shiftKey) => {
  const { opened } = await mountGraph([resourceNode('A')]);

  const focused = nodeOf(RESOURCE_ID);
  focused.focus();
  fireEvent.keyDown(focused, { key, shiftKey });

  expect(opened()).toEqual([]);
});

/**
 * The render adapter holds no projection before the selected Map's first
 * placement resolves, and drops it when the Map changes or a replacement Space
 * opens (`render-adapter.test.ts`); Resources are on the canvas exactly when it
 * holds one (`app-hooks.test.tsx`, "lays the Map out and hands the projection
 * to the render adapter"). With none held there is no Resource to focus, open
 * or describe.
 */
it('draws no Resource while the render adapter holds no projection', async () => {
  const { view } = await mountGraph([resourceNode('A')], undefined, undefined, 'nothing');

  expect(view.container.querySelector('.react-flow__node')).toBeNull();
});

/**
 * A placement change — a settled Edit, a resize draft — resolves its
 * replacement placement while the render adapter keeps the Resources it holds,
 * so a gesture already under way is not interrupted (`canvas-content.test.ts`,
 * "keeps drawing the Resources on the canvas while a replacement placement is
 * pending").
 * Those Resources stay authorable through that window.
 */
describe.each([['Reference Resource', spaceReferenceNode(), REFERENCE_ID]] as const)(
  'a %s held while a replacement placement resolves',
  (_kind, held, id) => {
    it.each(['Enter'])('leaves %s to its plugin', async (key) => {
      const { opened } = await mountGraph([held], undefined, undefined, 'replacing');
      const focused = nodeOf(id);
      focused.focus();

      fireEvent.keyDown(focused, { key });

      expect(opened()).toEqual([]);
    });

    it('announces the authoring keyboard commands', async () => {
      await mountGraph([held], undefined, undefined, 'replacing');

      expect(nodeOf(id)).toHaveAccessibleDescription(
        'Press space to read a Resource in Full View, backspace or delete to remove it from this Map, and escape to cancel a move or unselect it. From a selected Resource, press the arrow keys to go along the Active Graph, or shift and the arrow keys to move it.',
      );
    });
  },
);

describe('the Resource affordance', () => {
  it('opens the Resource rather than renaming its title on the graph', async () => {
    const { opened } = await mountGraph([resourceNode('A', RESOURCE_ID, true)]);

    fireEvent.click(screen.getByRole('button', { name: 'Open Resource A' }));

    await waitFor(() => expect(opened()).toEqual([RESOURCE_ID]));
    expect(screen.queryByRole('textbox', { name: 'Resource title' })).not.toBeInTheDocument();
  });
});

describe('withdrawing canvas authoring from an Open Resource', () => {
  it('withdraws body editing and resize through the same complete gate', async () => {
    const opened = resourceNode('A', RESOURCE_ID, true);
    opened.data.mapContent = { open: true };
    const { view, setTitleEditing } = await mountGraph([opened]);

    // Drawn transparent over the body, so present rather than visible.
    expect(
      await screen.findByRole('button', { name: 'Edit Markdown source of A' }),
    ).toBeInTheDocument();
    expect(view.container.querySelector('.react-flow__resize-control')).toBeInTheDocument();

    setTitleEditing(false);

    expect(screen.queryByRole('button', { name: 'Edit Markdown source of A' })).toBeNull();
    expect(view.container.querySelector('.react-flow__resize-control')).toBeNull();
  });

  it.each(['Enter', ' '])(
    'does not Open a Resource with %s pressed in its source editor',
    async (key) => {
      const drawn = resourceNode('A', RESOURCE_ID, true);
      drawn.data.mapContent = { open: true };
      const { opened } = await mountGraph([drawn]);
      fireEvent.click(await screen.findByRole('button', { name: 'Edit Markdown source of A' }));

      const editor = await screen.findByRole('textbox', { name: 'Markdown source of A' });
      editor.focus();
      expect(editor).toBe(document.activeElement);
      fireEvent.keyDown(editor, { key });

      expect(opened()).toEqual([]);
    },
  );
});

test('reports a live Resource title edit so Space chrome can withdraw', async () => {
  const { titleEditingChanged } = await mountGraph([resourceNode('A', RESOURCE_ID, true)]);

  fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));

  expect(titleEditingChanged).toHaveBeenLastCalledWith(true);
});

test('returns Space chrome when it unmounts over a live Resource title edit', async () => {
  const { titleEditingChanged, view } = await mountGraph([resourceNode('A', RESOURCE_ID, true)]);

  fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));
  expect(titleEditingChanged).toHaveBeenLastCalledWith(true);
  view.unmount();

  expect(titleEditingChanged).toHaveBeenLastCalledWith(false);
});

/**
 * React Flow's control begins its drag through real d3-drag, which reads
 * `event.view.document` on the native mouse event — and jsdom's own `MouseEvent`
 * constructor rejects this environment's ambient `window` as a `view` even
 * though it is the real one, so the event is built and dispatched directly
 * rather than through `fireEvent`, which goes through that same constructor.
 */
function mouseEventInView(type: 'mousedown' | 'mousemove', clientX = 0, clientY = 0): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
  Object.defineProperty(event, 'view', { value: window, configurable: true });
  return event;
}

/**
 * A touch gesture on that same control, built by hand for a neighbouring
 * reason: jsdom has `TouchEvent` but no `Touch` constructor, so a `TouchInit`
 * cannot be filled. The two lists the gesture is read through are installed on
 * the event afterwards — `changedTouches`, which d3-drag identifies and
 * positions the gesture from, and `touches`, which is where React Flow's
 * `getEventPosition` looks once it sees no `clientX` on the event itself.
 */
function touchEventOnControl(
  type: 'touchstart' | 'touchmove' | 'touchend',
  clientX = 0,
  clientY = 0,
): TouchEvent {
  const event = new TouchEvent(type, { bubbles: true, cancelable: true });
  const touch = { identifier: 0, clientX, clientY };
  Object.defineProperty(event, 'changedTouches', { value: [touch], configurable: true });
  Object.defineProperty(event, 'touches', { value: [touch], configurable: true });
  return event;
}

/** The one bottom-right control the Open Resource draws. */
function resizeControl(): Element {
  const control = document.querySelector('.react-flow__resize-control.bottom.right');
  if (control === null) throw new Error('No resize control is drawn for Resource A.');
  return control;
}

/** Press that control. */
function pressResizeControl(): void {
  act(() => {
    resizeControl().dispatchEvent(mouseEventInView('mousedown'));
  });
}

/**
 * One frame of a touch gesture. Unlike the mouse, every frame goes to the
 * control element: d3-drag keeps a touch gesture's `touchmove`/`touchend` on
 * the element it began on, and moves only the mouse's to the window.
 */
function touchResizeControl(
  type: 'touchstart' | 'touchmove' | 'touchend',
  clientX = 0,
  clientY = 0,
): void {
  act(() => {
    resizeControl().dispatchEvent(touchEventOnControl(type, clientX, clientY));
  });
}

/** Carry a pressed control to a pointer position, the way one drag frame does. */
function dragResizeControlTo(clientX: number, clientY: number): void {
  act(() => {
    window.dispatchEvent(mouseEventInView('mousemove', clientX, clientY));
  });
}

/**
 * Resize is Resource behaviour rather than kind behaviour (ADR 0122): a Resource owns
 * the surrounding rect and the resize interaction, while a kind owns only what
 * fills an Open Resource. That is content ownership and must not read back as a
 * second resize gate.
 */
describe('resize belongs to Resource rather than to a Resource kind', () => {
  it('offers a resize operation to a selected Resource whatever its kind', async () => {
    const reference = spaceReferenceNode();
    reference.data.mapContent = { open: true };
    reference.data.selectedForAuthoring = true;
    const { view } = await mountGraph([reference]);

    expect(view.container.querySelector('.react-flow__resize-control')).toBeInTheDocument();
  });

  it('offers a resize operation to a selected Closed Resource, and none to an unselected one', async () => {
    const closed = resourceNode('A');
    closed.data.selectedForAuthoring = true;
    const { view } = await mountGraph([closed]);
    expect(view.container.querySelector('.react-flow__resize-control')).toBeInTheDocument();
    view.unmount();

    const unselected = await mountGraph([resourceNode('A')]);
    expect(unselected.view.container.querySelector('.react-flow__resize-control')).toBeNull();
  });

  /**
   * `onResizeStart` is what the composition put on the node's data
   * (`projection.ts`'s `ResourceNodeData.resize`); a mouse press on the drawn
   * control is what invokes it, through the real `NodeResizeControl` rather
   * than a stand-in for it. One drag both selects the Resource and grows it —
   * never a separate click first.
   */
  it('routes one resize lifecycle from the control to the canvas capability', async () => {
    const opened = resourceNode('A', RESOURCE_ID, false);
    opened.data.mapContent = { open: true };
    opened.data.selectedForAuthoring = true;
    const onSelectResource = vi.fn();
    const resourceResize: ResourceResize = {
      drawEditors: vi.fn(),
      beginResize: vi.fn(),
      previewResize: vi.fn(),
      finishResize: vi.fn(),
      cancelResize: vi.fn(),
    };
    await mountGraph([opened], onSelectResource, resourceResize);

    pressResizeControl();

    expect(onSelectResource).toHaveBeenCalledWith(RESOURCE_ID);
    expect(resourceResize.beginResize).toHaveBeenCalledWith(RESOURCE_ID);

    dragResizeControlTo(80, 60);
    expect(resourceResize.previewResize).toHaveBeenCalledWith(RESOURCE_ID, expect.any(Object));

    fireEvent.pointerUp(window);
    expect(resourceResize.finishResize).toHaveBeenCalledWith(RESOURCE_ID);
  });

  /**
   * The whole gesture reaches the capability and proposes nothing to React
   * Flow's own node array.
   *
   * `NodeResizeControl` asks `shouldResize` before it emits anything, and the
   * Resource answers `false` to every frame while still handing the proposed rect
   * on (`ResourceNode`). So the only producer of a `dimensions` change never runs,
   * and there is no node-only rect for anything downstream to have to reject:
   * the next projected draft publishes the resized Resource, its displaced
   * neighbours, handles and Edges together.
   */
  it('proposes no node change to React Flow while it resizes', async () => {
    const opened = resourceNode('A', RESOURCE_ID, false);
    opened.data.mapContent = { open: true };
    opened.data.selectedForAuthoring = true;
    const resourceResize: ResourceResize = {
      drawEditors: vi.fn(),
      beginResize: vi.fn(),
      previewResize: vi.fn(),
      finishResize: vi.fn(),
      cancelResize: vi.fn(),
    };
    const { nodesChanged } = await mountGraph([opened], () => undefined, resourceResize);
    nodesChanged.mockClear();

    pressResizeControl();
    dragResizeControlTo(80, 60);
    dragResizeControlTo(160, 120);
    fireEvent.pointerUp(window);

    expect(resourceResize.previewResize).toHaveBeenCalledTimes(2);
    expect(nodesChanged).not.toHaveBeenCalled();
  });

  it('routes loss of an active resize to cancellation', async () => {
    const opened = resourceNode('A', RESOURCE_ID, false);
    opened.data.mapContent = { open: true };
    opened.data.selectedForAuthoring = true;
    const resourceResize: ResourceResize = {
      drawEditors: vi.fn(),
      beginResize: vi.fn(),
      previewResize: vi.fn(),
      finishResize: vi.fn(),
      cancelResize: vi.fn(),
    };
    await mountGraph([opened], () => undefined, resourceResize);
    pressResizeControl();

    fireEvent.blur(window);

    expect(resourceResize.cancelResize).toHaveBeenCalledWith(RESOURCE_ID);
    expect(resourceResize.finishResize).not.toHaveBeenCalled();
  });

  /**
   * A gesture outlives the re-renders the resize itself causes.
   *
   * Touch is what proves it, and ADR 0122 keeps resizing pointer *and* touch.
   * `NodeResizeControl` lists its resize callbacks among an effect's
   * dependencies and tears the d3-drag binding down with
   * `selection.on('.drag', null)` whenever they change — which strips every
   * `.drag` listener the control element carries. For a touch gesture that is
   * `touchmove` and `touchend`, which d3-drag leaves on the element for the
   * whole gesture, so the drag dies on its first frame; a mouse gesture happens
   * to survive only because d3-drag moved its two to the window at `mousedown`.
   *
   * The re-render is not hypothetical: the render adapter republishes the
   * projection on every preview frame, which is exactly the publish staged here
   * between the first frame and the second.
   */
  it('keeps a touch gesture alive across the projection its own frames publish', async () => {
    const opened = resourceNode('A', RESOURCE_ID, false);
    opened.data.mapContent = { open: true };
    opened.data.selectedForAuthoring = true;
    const resourceResize: ResourceResize = {
      drawEditors: vi.fn(),
      beginResize: vi.fn(),
      previewResize: vi.fn(),
      finishResize: vi.fn(),
      cancelResize: vi.fn(),
    };
    const { setNodes } = await mountGraph([opened], () => undefined, resourceResize);

    touchResizeControl('touchstart');
    expect(resourceResize.beginResize).toHaveBeenCalledWith(RESOURCE_ID);

    const republished = resourceNode('A', RESOURCE_ID, false);
    republished.data.mapContent = { open: true };
    republished.data.selectedForAuthoring = true;
    setNodes([republished]);

    touchResizeControl('touchmove', 80, 60);

    expect(resourceResize.previewResize).toHaveBeenCalledWith(RESOURCE_ID, expect.any(Object));
  });
});

/**
 * `C` is answered on the window, so what makes it safe is the guard it shares
 * with every shortcut (`key-bindings.ts`): text entry, menus and dialogs keep
 * their keys, and a button keeps only the Space and Enter that activate it.
 */
describe('the C shortcut', () => {
  it('adds a Resource from a focused Resource', async () => {
    const { addResource } = await mountGraph();

    fireEvent.keyDown(nodeOf(RESOURCE_ID), { key: 'c' });

    expect(addResource).toHaveBeenCalledTimes(1);
  });

  /**
   * A `c` typed into a field is a letter, not a command. The inline editor stops
   * its own key events before they reach the graph, which is why this asserts
   * through the editor rather than through a bare input: the guard covers
   * whatever text entry the canvas gains next.
   */
  it('is a letter while the caret is in the title editor', async () => {
    const { addResource } = await mountGraph();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));

    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Resource title' }), { key: 'c' });

    expect(addResource).not.toHaveBeenCalled();
  });

  /**
   * A modifier makes the key a browser or OS shortcut, and a repeat is one press
   * held down. Neither is a command, and the default stays with whoever else
   * wanted it.
   */
  it('ignores a modified press and a key repeat', async () => {
    const { addResource } = await mountGraph();
    const node = nodeOf(RESOURCE_ID);

    fireEvent.keyDown(node, { key: 'c', metaKey: true });
    fireEvent.keyDown(node, { key: 'c', ctrlKey: true });
    fireEvent.keyDown(node, { key: 'c', repeat: true });
    fireEvent.keyDown(node, { key: 'c', altKey: true });
    // Shift is the one a case-insensitive match lets through by construction:
    // the press arrives as `C`, which is exactly what an unmodified press under
    // Caps Lock looks like. `aria-keyshortcuts="C"` announces the unmodified
    // key, and this is the guard that makes that announcement true.
    fireEvent.keyDown(node, { key: 'C', shiftKey: true });

    expect(addResource).not.toHaveBeenCalled();
  });

  /**
   * And Caps Lock is not a modifier: it changes the character, never `shiftKey`,
   * so the shortcut has to keep working with it on.
   */
  it('answers an unmodified C typed with Caps Lock on', async () => {
    const { addResource } = await mountGraph();

    fireEvent.keyDown(nodeOf(RESOURCE_ID), { key: 'C' });

    expect(addResource).toHaveBeenCalledTimes(1);
  });

  it('is withdrawn along with every other Resource authoring control', async () => {
    const { addResource, setTitleEditing } = await mountGraph();

    setTitleEditing(false);
    fireEvent.keyDown(nodeOf(RESOURCE_ID), { key: 'c' });

    expect(addResource).not.toHaveBeenCalled();
  });

  it.each(['inert', 'read-only'] as const)(
    'is withdrawn when the canvas surface is %s',
    async (policy) => {
      const { addResource, holdPolicy } = await mountGraph();

      holdPolicy(policy);
      fireEvent.keyDown(nodeOf(RESOURCE_ID), { key: 'c' });

      expect(addResource).not.toHaveBeenCalled();
    },
  );

  /**
   * A button answers Space and Enter and nothing else, so a `c` pressed after
   * clicking one is still the canvas's command, as it is after a click on the Dock.
   */
  it.each(['Zoom in', 'Zoom out', 'Fit view'] as const)(
    'adds a Resource from the %s control',
    async (name) => {
      const { addResource } = await mountGraph();

      fireEvent.keyDown(await screen.findByRole('button', { name }), { key: 'c' });

      expect(addResource).toHaveBeenCalledTimes(1);
    },
  );

  it('adds a Resource when focus is outside the canvas', async () => {
    const { addResource } = await mountGraph();

    fireEvent.keyDown(document.body, { key: 'c' });

    expect(addResource).toHaveBeenCalledTimes(1);
  });

  it.each(['menu', 'listbox', 'dialog', 'alertdialog'] as const)(
    'is a keypress inside a %s rather than a command',
    async (role) => {
      const { addResource } = await mountGraph();
      const surface = document.createElement('div');
      surface.setAttribute('role', role);
      const control = document.createElement('button');
      surface.append(control);
      document.body.append(surface);

      fireEvent.keyDown(control, { key: 'c' });
      surface.remove();

      expect(addResource).not.toHaveBeenCalled();
    },
  );

  /**
   * The shipped slider, not a stand-in for one.
   *
   * Found by its label rather than its role because Base UI keeps a thumb
   * `visibility: hidden` until it has measured the track, and jsdom measures
   * nothing — so the real control is absent from the accessibility tree here
   * while being an ordinary visible slider in a browser. What is asserted is
   * the rule: a range is a control rather than text entry, so it keeps the
   * Space and Enter the browser gives it and a letter is still the canvas's.
   */
  it('answers C on the zoom slider, which owns no letter', async () => {
    const { addResource } = await mountGraph();
    const slider = await screen.findByLabelText('Zoom');
    expect(slider).toHaveAttribute('type', 'range');

    fireEvent.keyDown(slider, { key: 'c' });

    expect(addResource).toHaveBeenCalledTimes(1);
  });
});

/**
 * Space reads the focused Resource in Full View: drawn over the canvas,
 * read-only, and left with Space or Escape back to the Resource.
 */
describe('Full View', () => {
  const enterFullView = async () => {
    const harness = await mountGraph();
    const node = nodeOf(RESOURCE_ID);
    node.focus();
    fireEvent.keyDown(node, { key: ' ' });
    return harness;
  };

  it('shows the focused Resource on Space, without Opening it', async () => {
    const { opened, fullViewOf } = await enterFullView();

    expect(fullViewOf()).toBe(RESOURCE_ID);
    const region = screen.getByRole('region', { name: 'Full View' });
    expect(region).toHaveFocus();
    expect(within(region).getByRole('heading', { name: 'A' })).toBeVisible();
    expect(opened()).toEqual([]);
  });

  it.each(['Escape', ' '])('leaves on %s, back to the Resource', async (key) => {
    const { opened, fullViewOf } = await enterFullView();

    fireEvent.keyDown(screen.getByRole('region', { name: 'Full View' }), { key });

    expect(fullViewOf()).toBeNull();
    expect(screen.queryByRole('region', { name: 'Full View' })).toBeNull();
    expect(nodeOf(RESOURCE_ID)).toHaveFocus();
    expect(opened()).toEqual([]);
  });

  // The host keeps no Open (ADR 0142), so Enter neither leaves nor Opens.
  it('stays on Enter, Opening nothing', async () => {
    const { opened, fullViewOf } = await enterFullView();

    // Flushes the updates the press schedules, which land after it returns.
    await act(() => {
      fireEvent.keyDown(screen.getByRole('region', { name: 'Full View' }), { key: 'Enter' });
      return Promise.resolve();
    });

    expect(fullViewOf()).toBe(RESOURCE_ID);
    expect(opened()).toEqual([]);
  });

  it('keeps a canvas command from running on the Map it covers', async () => {
    const { addResource } = await enterFullView();

    fireEvent.keyDown(screen.getByRole('region', { name: 'Full View' }), { key: 'c' });

    expect(addResource).not.toHaveBeenCalled();
  });

  it('is modal: the covered canvas is inert, and its window keys leave it alone', async () => {
    const { addResource } = await enterFullView();
    const canvas = nodeOf(RESOURCE_ID).closest('.react-flow');

    expect(canvas).toHaveAttribute('inert');
    fireEvent.keyDown(document.body, { key: 'c' });
    expect(addResource).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole('region', { name: 'Full View' }), { key: 'Escape' });

    expect(canvas).not.toHaveAttribute('inert');
    expect(nodeOf(RESOURCE_ID)).toHaveFocus();
  });

  it('ends when the canvas surface is held', async () => {
    const { fullViewOf, holdPolicy } = await enterFullView();

    // The plugin's surface settles its withdrawn commits after the hold lands.
    holdPolicy('inert');

    expect(fullViewOf()).toBeNull();
  });

  it('ends an open Full View when a source edit takes its Claim', async () => {
    const { fullViewOf, setSourceEditing } = await enterFullView();
    const canvas = nodeOf(RESOURCE_ID).closest('.react-flow');
    expect(fullViewOf()).toBe(RESOURCE_ID);
    expect(canvas).toHaveAttribute('inert');

    setSourceEditing(true);

    expect(fullViewOf()).toBeNull();
    expect(screen.queryByRole('region', { name: 'Full View' })).toBeNull();
    expect(canvas).not.toHaveAttribute('inert');

    setSourceEditing(false);
    expect(fullViewOf()).toBeNull();
  });
});

/** `P` shares the window and the guard with `C`, and acts only on a selection it can present from. */
describe('the P shortcut', () => {
  it('presents from the selected Resource, from wherever focus is', async () => {
    const { presentFrom } = await mountGraph([resourceNode('A', RESOURCE_ID, true)]);

    fireEvent.keyDown(document.body, { key: 'p' });

    expect(presentFrom).toHaveBeenCalledWith(RESOURCE_ID);
  });

  it('does nothing with no Resource selected', async () => {
    const { presentFrom } = await mountGraph();

    const press = fireEvent.keyDown(document.body, { key: 'p' });

    expect(presentFrom).not.toHaveBeenCalled();
    expect(press).toBe(true);
  });

  it('does nothing for a Resource off the Active Graph', async () => {
    const { presentFrom } = await mountGraph([resourceNode('B', OTHER_RESOURCE_ID, true)]);

    const press = fireEvent.keyDown(document.body, { key: 'p' });

    expect(presentFrom).not.toHaveBeenCalled();
    expect(press).toBe(true);
  });

  it('is a letter in the title editor and is withdrawn with a held surface', async () => {
    const { presentFrom, holdPolicy } = await mountGraph([resourceNode('A', RESOURCE_ID, true)]);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Resource title' }), { key: 'p' });
    fireEvent.keyDown(document.body, { key: 'p', metaKey: true });
    holdPolicy('inert');
    fireEvent.keyDown(document.body, { key: 'p' });

    expect(presentFrom).not.toHaveBeenCalled();
  });
});

/**
 * React Flow still subscribes keys on `document` — just not the delete pair.
 *
 * `deleteKeyCode` is `null`, so `useKeyPress` short-circuits for it, but the pan
 * and zoom *activation* codes keep their default Space and Meta and are live.
 * That is what makes the re-render assertion below worth keeping and what makes
 * the flat "no keydown at all" reading of it wrong: `useKeyPress` has the key
 * code in its listener effect's dependency array, so a fresh array per render
 * re-attaches `keydown`/`keyup` on `document` for every code still subscribed.
 */
describe("React Flow's document key subscriptions", () => {
  it('does not re-subscribe them on an unchanged re-render', async () => {
    const { rerender } = await mountGraph();
    const listen = vi.spyOn(document, 'addEventListener');

    rerender();

    expect(listen.mock.calls.filter(([type]) => type === 'keydown')).toEqual([]);
  });

  it('does not re-subscribe the F2 listener on an unrelated unchanged re-render', async () => {
    const { rerender } = await mountGraph();
    const listen = vi.spyOn(window, 'addEventListener');

    rerender();

    expect(listen.mock.calls.filter(([type]) => type === 'keydown')).toEqual([]);
  });
});

/**
 * Opening is a command of the *canvas*, and a Resource contains the text control
 * its content is edited in. The `C` shortcut asks this question too, and a Space typed into an Open Resource's editor is a
 * character rather than a request to open the Resource it is inside.
 *
 * Modelled with a plain `contenteditable` rather than the real editor because
 * `MarkdownSourceEditor` is reached by dynamic import: the rule under test is
 * about where the key came from, not which component put it there.
 */
describe.each([
  ['Enter', 'Enter'],
  ['Space', ' '],
] as const)('%s typed into a text control inside a Resource', (_name, key) => {
  it('is a keypress rather than a request to open that Resource', async () => {
    const { opened } = await mountGraph();
    const field = document.createElement('div');
    field.setAttribute('contenteditable', 'true');
    nodeOf(RESOURCE_ID).append(field);

    fireEvent.keyDown(field, { key });

    expect(opened()).toEqual([]);
  });
});

describe('dragging a Resource from the Resources list over canvas chrome', () => {
  it('does not offer a drop the pane will refuse', async () => {
    await mountGraph();
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
    expect(zoomIn.closest('.react-flow__pane')).toBeNull();

    const dataTransfer = {
      types: [RESOURCE_DRAG_TYPE],
      dropEffect: 'none',
      setData: () => undefined,
      getData: () => '',
    };
    fireEvent.dragOver(zoomIn, { dataTransfer });

    expect(dataTransfer.dropEffect).toBe('none');
  });
});

describe('dropping a Space from the Resources list', () => {
  const SPACE_ID = '3f2e1d0c-9b8a-4f7e-8d6c-5b4a3f2e1d0c';
  const carrying = (type: string) => ({
    types: [type],
    dropEffect: 'none',
    setData: () => undefined,
    getData: (asked: string) => (asked === type ? SPACE_ID : ''),
  });
  const pane = (): HTMLElement => {
    const found = document.querySelector<HTMLElement>('.react-flow__pane');
    if (found === null) throw new Error('No pane is drawn.');
    return found;
  };

  it('offers a Space drop on the pane, and places that Space at the drop point', async () => {
    const harness = await mountGraph();
    const dataTransfer = carrying(SPACE_DRAG_TYPE);

    fireEvent.dragOver(pane(), { dataTransfer });
    expect(dataTransfer.dropEffect).toBe('move');
    // jsdom has no `DragEvent`, so the pointer a real drop carries is given to
    // the plain event it builds instead.
    const drop = createEvent.drop(pane(), { dataTransfer });
    Object.defineProperties(drop, { clientX: { value: 300 }, clientY: { value: 200 } });
    fireEvent(pane(), drop);

    expect(harness.placeSpace).toHaveBeenCalledTimes(1);
    // A top-left anchor, the Resource centred on the pointer — the same anchor a
    // Resource drop authors.
    expect(harness.placeSpace).toHaveBeenCalledWith(SPACE_ID, {
      x: 300 - RESOURCE_SIZE.width / 2,
      y: 200 - RESOURCE_SIZE.height / 2,
    });
    expect(harness.addExistingResource).not.toHaveBeenCalled();
  });

  it('never reads a Space drop as a Resource drop, nor a Resource drop as a Space one', async () => {
    const harness = await mountGraph();

    fireEvent.drop(pane(), { dataTransfer: carrying(RESOURCE_DRAG_TYPE) });

    expect(harness.addExistingResource).toHaveBeenCalledWith(SPACE_ID, expect.anything());
    expect(harness.placeSpace).not.toHaveBeenCalled();
  });

  it('does not offer a Space drop over canvas chrome', async () => {
    const harness = await mountGraph();
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
    const dataTransfer = carrying(SPACE_DRAG_TYPE);

    fireEvent.dragOver(zoomIn, { dataTransfer });
    fireEvent.drop(zoomIn, { dataTransfer });

    expect(dataTransfer.dropEffect).toBe('none');
    expect(harness.placeSpace).not.toHaveBeenCalled();
  });

  it('places nothing while the canvas is not authorable', async () => {
    const harness = await mountGraph(undefined, undefined, undefined, 'nothing');
    const dataTransfer = carrying(SPACE_DRAG_TYPE);

    fireEvent.dragOver(pane(), { dataTransfer });
    fireEvent.drop(pane(), { dataTransfer });

    expect(dataTransfer.dropEffect).toBe('none');
    expect(harness.placeSpace).not.toHaveBeenCalled();
  });
});
