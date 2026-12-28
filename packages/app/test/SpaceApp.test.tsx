import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  type RenderResult,
} from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  EMPTY_ASSET_REF,
  newUuid,
  spaceSnapshotSchema,
  uuidSchema,
  type SpaceSnapshot,
} from '@project/core';
import { loadSpaceSnapshot } from '@project/graph';
import { productDestinationPath } from '@project/http';
import {
  MemorySpaceBackend,
  MemorySpaceBackendTestControl,
  type SpaceSession,
} from '@project/persistence';
import { mountSpaceApp } from '../src/SpaceApp';
import { canRetreat } from '../src/navigation';
import { createBrowserLocation } from '../src/browser-location';
import { recordingHistory } from './browser-history';
import { mountSpace } from './space-mounting';
import { composeApp } from '../src/compose-app';
import { openTestSpace } from './opened-space';
import { createOpenSpaces } from '../src/open-spaces';
import { OpenSpacesApplication } from '../src/components/OpenSpacesApplication';
import {
  beginRename,
  exitSpaceItem,
  createResource,
  createResourceControl,
  identityRenameItem,
  newMap,
  openGraphMenu,
  openMapMenu,
  confirmDeletion,
  presentControl,
  unavailable,
  waitUntilMapContinuationReady,
} from './command-dock';
import { CANVAS } from '../src/space-authoring';
import { PRESENT_OFF_GRAPH, PRESENT_WHILE_EDITING } from '../src/canvas-commands';
import type { MapSurface } from '../src/map-surface';
import type { MapView } from '../src/map-view';
import { refusingFullscreen } from './fullscreen';
import { unlinkedPresentations } from './presentations';
import { stubResizeObserver } from './resize-observer';
import { TestAssets } from './markdown-texts';

const SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const MISSING_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const OWNED_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000006');
const OUTSIDE_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000007');
const OTHER_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000008');
const OTHER_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000009');

const snapshot = (title: string, resourceTitle: string, x: number, y: number): SpaceSnapshot =>
  spaceSnapshotSchema.parse({
    id: SPACE_ID,
    document: {
      version: 1,
      title,
      maps: [
        {
          id: MAP_ID,
          title: 'Map',
          kind: 'positioned',
          positions: { [RESOURCE_ID]: { x, y } },
          // A Map owns at least one Graph (ADR 0040), and one Resource has
          // nothing to connect — so the Graph it opens on holds no Edges.
          graphs: [{ id: OWNED_GRAPH_ID, title: 'Graph', edges: [] }],
        },
      ],
      defaultMap: MAP_ID,
    },
    resources: [
      {
        id: RESOURCE_ID,
        document: { title: resourceTitle, kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
      },
    ],
  });

/**
 * The same Space with its Map owning a Graph that reaches a Resource the Space
 * does not hold — the unloadable snapshot every test below is about.
 *
 * An Edge is closed over the Resources its owning Map positions (ADR 0040), so
 * the dangling endpoint lives inside the Map rather than beside it, and
 * intake names it there.
 */
const withDanglingGraph = (base: SpaceSnapshot, title: string): SpaceSnapshot => ({
  ...base,
  document: {
    ...base.document,
    title,
    maps: (base.document.maps ?? []).map((m) => ({
      ...m,
      graphs: [
        { id: GRAPH_ID, title: 'Graph', edges: [{ from: RESOURCE_ID, to: MISSING_RESOURCE_ID }] },
      ],
      // Named outright rather than carried through: replacing the owned Graphs
      // would otherwise strand an inherited `activeGraph` on an id this Map
      // no longer holds, and the snapshot would be unloadable for two reasons
      // where these tests are about one.
      activeGraph: GRAPH_ID,
    })),
  },
});

/** Until the session has saved everything it was given. */
const settled = (session: SpaceSession): Promise<void> =>
  waitFor(() => expect(session.getState().persistence.kind).toBe('settled'));

const runtime = (value: SpaceSnapshot) => {
  const loaded = loadSpaceSnapshot(value);
  if (!loaded.ok) throw new Error(loaded.errors.map((error) => error.message).join('\n'));
  return loaded.space;
};

beforeAll(() => {
  stubResizeObserver();
});

afterAll(() => vi.unstubAllGlobals());

/**
 * **Exit is withheld from the meta Space, and from nothing else.**
 *
 * "Is there a Space I was opened *from*" is a different question, and it
 * answers `null` for every Space reached by its own URL — `open`,
 * `openResolvedPath` and the startup path all record no opener. Asking it would
 * grey out Exit on a Space a pasted link opened, although `openSpaces.exit`
 * would exit it. The rule the surface means is the one
 * `open-spaces.ts` enforces: the meta Space is permanent and every other open
 * Space can be left.
 */
it('offers Exit on a Space opened by its own address, which has no opener', async () => {
  const meta = snapshot('Meta', 'Meta Resource', 0, 0);
  const other = { ...snapshot('Elsewhere', 'Other Resource', 0, 0), id: newUuid() };
  const backend = new MemorySpaceBackend(
    SPACE_ID,
    [meta, other].map((value) => ({ snapshot: value, revision: 0n, exportedRevision: null })),
  );
  const spaces = createOpenSpaces({
    fullscreen: refusingFullscreen,
    presentations: unlinkedPresentations,
    backend,
    metaSpaceId: SPACE_ID,
    metaSpaceTitle: meta.document.title,
    newId: newUuid,
    history: recordingHistory(),
  });
  const initial = await spaces.open(SPACE_ID);
  render(<OpenSpacesApplication spaces={spaces} initial={initial} />);

  // The meta Space is the one that cannot be exited, and it says so.
  expect(unavailable(exitSpaceItem('Meta'))).toBe(true);
  fireEvent.keyDown(document.body, { key: 'Escape' });

  // Opened by id and not from anywhere, which is what a pasted address does.
  await act(async () => {
    await spaces.open(other.id);
  });

  expect(unavailable(exitSpaceItem('Elsewhere'))).toBe(false);
});

it('keeps a hidden Space presentation unchanged when the active Space receives Escape', async () => {
  const base = snapshot('First Space', 'First Resource', 0, 0);
  const first = {
    ...base,
    document: {
      ...base.document,
      maps: base.document.maps?.map((m) => ({
        ...m,
        graphs: [
          { id: OWNED_GRAPH_ID, title: 'Graph', edges: [{ from: RESOURCE_ID, to: RESOURCE_ID }] },
        ],
      })),
    },
  };
  const second = { ...snapshot('Second Space', 'Second Resource', 0, 0), id: newUuid() };
  const backend = new MemorySpaceBackend(
    SPACE_ID,
    [first, second].map((value) => ({
      snapshot: value,
      revision: 0n,
      exportedRevision: null,
    })),
  );
  const spaces = createOpenSpaces({
    fullscreen: refusingFullscreen,
    presentations: unlinkedPresentations,
    backend,
    metaSpaceId: SPACE_ID,
    metaSpaceTitle: first.document.title,
    newId: newUuid,
    history: recordingHistory(),
  });
  const initial = await spaces.open(SPACE_ID);
  render(<OpenSpacesApplication spaces={spaces} initial={initial} />);
  await act(async () => {
    initial.app.navigation.present();
    await Promise.resolve();
  });
  expect(initial.app.navigation.getState().mode).toBe('presenting');
  await act(async () => {
    await spaces.open(second.id);
  });

  fireEvent.keyDown(document.body, { key: 'Escape' });

  expect(initial.app.navigation.getState().mode).toBe('presenting');
});

/** A meta Space whose one Resource is on its Active Graph, by an Edge to itself. */
const presentableMeta = (): SpaceSnapshot => {
  const base = snapshot('First Space', 'First Resource', 0, 0);
  return {
    ...base,
    document: {
      ...base.document,
      maps: base.document.maps?.map((m) => ({
        ...m,
        graphs: [
          { id: OWNED_GRAPH_ID, title: 'Graph', edges: [{ from: RESOURCE_ID, to: RESOURCE_ID }] },
        ],
      })),
    },
  };
};

const openPresentable = async (
  others: readonly SpaceSnapshot[] = [],
  first: SpaceSnapshot = presentableMeta(),
) => {
  const backend = new MemorySpaceBackend(
    SPACE_ID,
    [first, ...others].map((value) => ({ snapshot: value, revision: 0n, exportedRevision: null })),
  );
  const spaces = createOpenSpaces({
    fullscreen: refusingFullscreen,
    presentations: unlinkedPresentations,
    backend,
    metaSpaceId: SPACE_ID,
    metaSpaceTitle: first.document.title,
    newId: newUuid,
    history: recordingHistory(),
  });
  const initial = await spaces.open(SPACE_ID);
  await act(async () => {
    render(<OpenSpacesApplication spaces={spaces} initial={initial} />, { wrapper: TestAssets });
    await Promise.resolve();
  });
  act(() => initial.app.adapter.getState().selectResource(RESOURCE_ID));
  return { spaces, initial };
};

const pressP = async (target: Element = document.body): Promise<void> => {
  await act(async () => {
    fireEvent.keyDown(target, { key: 'p' });
    await Promise.resolve();
  });
};

/** Focus the presentable Resource's node, as a click on it would, and return it. */
const focusResource = (): HTMLElement => {
  const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${RESOURCE_ID}"]`);
  if (node === null) throw new Error('the presentable Resource is drawn');
  act(() => node.focus());
  return node;
};

/** `P` is answered on the window by every mounted canvas, so the Space it reaches is App's to decide. */
describe('the P shortcut across open Spaces', () => {
  it('is answered by the Space on screen and not by a hidden one', async () => {
    const second = { ...snapshot('Second Space', 'Second Resource', 0, 0), id: newUuid() };
    const { spaces, initial } = await openPresentable([second]);
    await act(async () => {
      await spaces.open(second.id);
    });

    await pressP();

    expect(initial.app.navigation.getState().mode).toBe('overview');
  });

  it('does not start the presentation again while it is being presented', async () => {
    const { initial } = await openPresentable();
    await pressP();
    expect(initial.app.navigation.getState().mode).toBe('presenting');
    act(() => initial.app.navigation.advance());
    expect(canRetreat(initial.app.navigation.getState())).toBe(true);

    await pressP();

    expect(canRetreat(initial.app.navigation.getState())).toBe(true);
  });
});

/**
 * Present from here's rail item and `P` run one Canvas command, so they answer
 * alike. `P` is pressed where focus is: closing the rail's menu leaves it on the
 * Actions trigger, whose toolbar keeps its keys from the canvas, so the reader
 * returns to the selected Resource to press it.
 */
describe('Present from here, by key and on the rail', () => {
  const presentItem = async (): Promise<HTMLElement> => {
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Resource First Resource' }),
    );
    return screen.findByRole('menuitem', { name: /^Present from here/ });
  };
  const closeMenu = async (): Promise<void> => {
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  };
  const pressPOnTheResource = (): Promise<void> => pressP(focusResource());

  it('offers the item and answers the key on the Active Graph', async () => {
    const { initial } = await openPresentable();

    expect(await presentItem()).not.toHaveAttribute('aria-disabled', 'true');
    await closeMenu();
    await pressPOnTheResource();

    expect(initial.app.navigation.getState().mode).toBe('presenting');
  });

  it('greys the item with the reason off the Active Graph, and leaves the key alone', async () => {
    const { initial } = await openPresentable([], snapshot('First Space', 'First Resource', 0, 0));

    const item = await presentItem();
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(within(screen.getByRole('menu')).getByText(PRESENT_OFF_GRAPH)).toBeVisible();
    await closeMenu();
    await pressPOnTheResource();

    expect(initial.app.navigation.getState().mode).toBe('overview');
  });

  it('greys the item with the reason while an edit is in progress, and leaves the key alone', async () => {
    const { initial } = await openPresentable();
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource First Resource' }));
    // The Open lands at once and the text is read after it (ADR 0178), so Edit
    // is the Open Resource's once its rail has redrawn.
    await screen.findByRole('button', { name: 'Close Resource First Resource' });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource First Resource' }));
    await screen.findByRole('textbox', { name: 'Markdown source of First Resource' });

    const item = await presentItem();
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(within(screen.getByRole('menu')).getByText(PRESENT_WHILE_EDITING)).toBeVisible();
    await closeMenu();
    expect(
      screen.getByRole('textbox', { name: 'Markdown source of First Resource' }),
    ).toBeInTheDocument();
    await pressPOnTheResource();

    expect(initial.app.navigation.getState().mode).toBe('overview');
  });
});

/**
 * A source edit's draft lives with its drawing, so the Map that draws it is
 * held and Full View is withdrawn until the edit ends (ADR 0192).
 */
describe('a source edit holds its Map', () => {
  const SECOND_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-00000000000a');
  /** The presentable Space with a second Graph on its Map and a second Map beside it. */
  const twoMaps = (): SpaceSnapshot => {
    const base = presentableMeta();
    const [first] = base.document.maps ?? [];
    if (first === undefined) throw new Error('the presentable Space has a Map');
    return spaceSnapshotSchema.parse({
      ...base,
      document: {
        ...base.document,
        maps: [
          {
            ...first,
            graphs: [...first.graphs, { id: SECOND_GRAPH_ID, title: 'Second', edges: [] }],
          },
          {
            id: OTHER_MAP_ID,
            title: 'Other Map',
            kind: 'positioned',
            positions: {},
            graphs: [{ id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] }],
          },
        ],
      },
    });
  };
  const source = (): HTMLElement =>
    screen.getByRole('textbox', { name: 'Markdown source of First Resource' });
  const fullViewItem = async (): Promise<HTMLElement | null> => {
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Resource First Resource' }),
    );
    const item = within(await screen.findByRole('menu')).queryByRole('menuitem', {
      name: 'Read in Full View',
    });
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    return item;
  };
  const pressSpaceOnTheResource = async (): Promise<void> => {
    const node = focusResource();
    await act(async () => {
      fireEvent.keyDown(node, { key: ' ' });
      await Promise.resolve();
    });
  };
  /** A move and the placement it resolves, settled inside the test's boundary. */
  const moved = async (move: () => void): Promise<void> => {
    await act(async () => {
      move();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  /** Discard the changed draft from its tab's close control, answering the question it asks. */
  const discardDraft = async (): Promise<void> => {
    fireEvent.click(screen.getByLabelText('Close First Resource'));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );
  };
  const leavingControls = (): HTMLElement[] => [
    screen.getByTestId('selected-canvas'),
    screen.getByTestId('space-title'),
    screen.getByRole('button', { name: /^Spaces\./ }),
  ];

  it('holds leaving the Map and withdraws Full View until the edit ends, and keeps Graphs live', async () => {
    const { spaces, initial } = await openPresentable([], twoMaps());
    const { navigation } = initial.app;
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource First Resource' }));
    await screen.findByRole('button', { name: 'Close Resource First Resource' });
    expect(await fullViewItem()).not.toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource First Resource' }));
    await screen.findByRole('textbox', { name: 'Markdown source of First Resource' });
    source().focus();
    fireEvent.paste(source(), { clipboardData: { getData: () => 'A draft' } });
    expect(source()).toHaveTextContent('A draft');

    await waitFor(() => expect(leavingControls().map(unavailable)).toEqual([true, true, true]));
    expect(unavailable(screen.getByTestId('active-graph'))).toBe(false);

    await moved(() => spaces.browserLocation.chooseMap(OTHER_MAP_ID));
    expect(navigation.getState().selectedMapId).toBe(MAP_ID);
    expect(await fullViewItem()).toBeNull();
    await pressSpaceOnTheResource();
    expect(screen.queryByRole('region', { name: 'Full View' })).toBeNull();

    await moved(() => spaces.browserLocation.activateGraph(SECOND_GRAPH_ID));
    expect(navigation.getState().activeGraphId).toBe(SECOND_GRAPH_ID);
    expect(source()).toHaveTextContent('A draft');

    await discardDraft();
    await waitFor(() =>
      expect(
        screen.queryByRole('textbox', { name: 'Markdown source of First Resource' }),
      ).toBeNull(),
    );
    await waitFor(() => expect(leavingControls().map(unavailable)).toEqual([false, false, false]));
    expect(await fullViewItem()).not.toBeNull();
    await moved(() => spaces.browserLocation.chooseMap(OTHER_MAP_ID));
    expect(navigation.getState().selectedMapId).toBe(OTHER_MAP_ID);
  });

  it('holds leaving the Map from the moment the edit begins', async () => {
    const { spaces, initial } = await openPresentable([], twoMaps());
    const { navigation } = initial.app;
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource First Resource' }));
    await screen.findByRole('button', { name: 'Close Resource First Resource' });
    expect(screen.queryByRole('textbox', { name: 'Markdown source of First Resource' })).toBeNull();
    const edit = await screen.findByRole('button', { name: 'Edit Resource First Resource' });
    fireEvent.click(edit);
    expect(spaces.pluginGate.editingSource()).toBe(true);
    spaces.browserLocation.chooseMap(OTHER_MAP_ID);
    expect(navigation.getState().selectedMapId).toBe(MAP_ID);
    await screen.findByRole('textbox', { name: 'Markdown source of First Resource' });
    expect(navigation.getState().selectedMapId).toBe(MAP_ID);
  });

  it.each([
    [
      'Save',
      async (): Promise<void> => {
        fireEvent.click(
          await screen.findByRole('button', { name: 'Save Resource First Resource' }),
        );
      },
    ],
    ['the tab’s close control', discardDraft],
  ])('lifts the hold when %s ends the edit', async (_way, end) => {
    const { spaces, initial } = await openPresentable([], twoMaps());
    const { navigation } = initial.app;
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource First Resource' }));
    await screen.findByRole('button', { name: 'Close Resource First Resource' });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource First Resource' }));
    await screen.findByRole('textbox', { name: 'Markdown source of First Resource' });
    source().focus();
    fireEvent.paste(source(), { clipboardData: { getData: () => 'A draft' } });
    await waitFor(() => expect(leavingControls().map(unavailable)).toEqual([true, true, true]));

    await end();
    await waitFor(() =>
      expect(
        screen.queryByRole('textbox', { name: 'Markdown source of First Resource' }),
      ).toBeNull(),
    );
    await waitFor(() => expect(leavingControls().map(unavailable)).toEqual([false, false, false]));
    expect(await fullViewItem()).not.toBeNull();
    await moved(() => spaces.browserLocation.chooseMap(OTHER_MAP_ID));
    expect(navigation.getState().selectedMapId).toBe(OTHER_MAP_ID);
  });
});

describe('Space app conflict recovery', () => {
  it('replaces the visible runtime and editor placement when remote state is accepted', async () => {
    const local = snapshot('Local space', 'Local resource', 10, 20);
    const remote = snapshot('Remote space', 'Remote resource', 900, 700);
    const backend = new MemorySpaceBackend(SPACE_ID, [
      { snapshot: remote, revision: 4n, exportedRevision: null },
    ]);
    const { spaceSession: session, spaceResources } = openTestSpace(backend, {
      snapshot: local,
      revision: 3n,
      exportedRevision: null,
    });
    session.submit(local);
    await new Promise<void>((resolve) => {
      if (session.getState().persistence.kind === 'conflicted') resolve();
      else {
        const unsubscribe = session.subscribe(() => {
          if (session.getState().persistence.kind !== 'conflicted') return;
          unsubscribe();
          resolve();
        });
      }
    });

    let view: RenderResult | undefined;
    mountSpace(
      {
        id: runtime(local).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => {
        if (view === undefined) view = render(app);
        else view.rerender(app);
      },
    );
    expect(within(screen.getByTestId('command-dock')).getByText('Local space')).toBeVisible();
    expect(screen.getByRole('alertdialog', { name: 'Changes conflict' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Keep local and retry' })).toBeVisible();

    fireEvent.click(screen.getByTestId('persistence-accept-remote'));

    expect(
      await within(screen.getByTestId('command-dock')).findByText('Remote space'),
    ).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Remote resource' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Local resource' })).not.toBeInTheDocument();
    expect(session.getState().working).toEqual(remote);
    const resourceNode = screen
      .getByRole('heading', { name: 'Remote resource' })
      .closest('.react-flow__node');
    expect(resourceNode).toHaveStyle({ transform: 'translate(900px,700px)' });
  });

  interface RefusedRemote {
    readonly local: SpaceSnapshot;
    readonly session: SpaceSession;
  }

  /**
   * A conflicted session whose remote snapshot does not load. Mounted, with the
   * accept already clicked, because both tests below assert on what that leaves
   * behind.
   */
  const refusedRemote = async (): Promise<RefusedRemote> => {
    const local = snapshot('Local space', 'Local resource', 10, 20);
    const dangling = withDanglingGraph(local, 'Remote space');
    const control = new MemorySpaceBackendTestControl();
    control.queueResult({
      kind: 'conflict',
      conflicts: [
        {
          spaceId: SPACE_ID,
          current: { snapshot: dangling, revision: 4n, exportedRevision: null },
        },
      ],
    });
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [], control),
      {
        snapshot: local,
        revision: 3n,
        exportedRevision: null,
      },
    );
    session.submit(local);
    await new Promise<void>((resolve) => {
      const unsubscribe = session.subscribe(() => {
        if (session.getState().persistence.kind !== 'conflicted') return;
        unsubscribe();
        resolve();
      });
    });

    let view: RenderResult | undefined;
    mountSpace(
      {
        id: runtime(local).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => {
        if (view === undefined) view = render(app);
        else view.rerender(app);
      },
    );

    // The canvas is mounted while placement is pending, so its viewport
    // controls settle once the Resources are placed; waiting for them keeps
    // that update inside this test.
    await screen.findByRole('heading', { name: 'Local resource', hidden: true });
    fireEvent.click(screen.getByTestId('persistence-accept-remote'));
    return { local, session };
  };

  /**
   * `acceptRemote` is an `onClick` handler (`dock-chrome.ts`), and React error
   * boundaries do not catch throws from event handlers — so a throw here escapes
   * to the window rather than reaching `SpaceAppFailure`, and the session has
   * *already* published the unloadable snapshot as settled working state. The
   * page then still shows the stale local Space with no conflict left to
   * resolve and no way back. Validate the remote snapshot before accepting it.
   */
  it('refuses an unloadable remote snapshot instead of accepting it into the session', async () => {
    const { local, session } = await refusedRemote();

    // In the alert's own text, not an attribute: `role="alert"` announces what
    // it contains, and a reason a pointer has to hover to reach is one a
    // keyboard or touch user never gets.
    const refusal = await screen.findByTestId('persistence-remote-refused');
    expect(refusal).toHaveTextContent('The remote Space is invalid and was not accepted');
    expect(refusal).toHaveTextContent(MISSING_RESOURCE_ID);
    expect(session.getState().working).toEqual(local);
    expect(session.getState().persistence.kind).toBe('conflicted');
  });

  /**
   * A refusal explains one remote snapshot. `resolveConflict` commits again
   * without leaving the conflicted state, so the next conflict can arrive
   * carrying a different — and loadable — remote. Holding the old sentence over
   * it tells the author their work cannot be replaced when in fact it can.
   */
  it('drops a refusal once a different remote snapshot is the one in conflict', async () => {
    const local = snapshot('Local space', 'Local resource', 10, 20);
    const dangling = withDanglingGraph(local, 'Broken remote');
    const loadable = snapshot('Remote space', 'Remote resource', 900, 700);
    const control = new MemorySpaceBackendTestControl();
    control.queueResult({
      kind: 'conflict',
      conflicts: [
        {
          spaceId: SPACE_ID,
          current: { snapshot: dangling, revision: 4n, exportedRevision: null },
        },
      ],
    });
    control.queueResult({
      kind: 'conflict',
      conflicts: [
        {
          spaceId: SPACE_ID,
          current: { snapshot: loadable, revision: 5n, exportedRevision: null },
        },
      ],
    });
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [], control),
      {
        snapshot: local,
        revision: 3n,
        exportedRevision: null,
      },
    );
    session.submit(local);
    await waitFor(() => expect(session.getState().persistence.kind).toBe('conflicted'));

    let view: RenderResult | undefined;
    mountSpace(
      {
        id: runtime(local).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => {
        if (view === undefined) view = render(app);
        else view.rerender(app);
      },
    );
    fireEvent.click(screen.getByTestId('persistence-accept-remote'));
    expect(await screen.findByTestId('persistence-remote-refused')).toBeVisible();

    // `act` around the synchronous publication only, and the wait outside it.
    // Nesting `waitFor` inside `act` puts the commit's asynchronous conflict
    // reply inside the window where Testing Library sets the act environment
    // false on purpose, and React then warns about the very flush it was asked
    // for.
    act(() => {
      session.resolveConflict(local);
    });
    await waitFor(() => {
      const { persistence } = session.getState();
      expect(persistence.kind === 'conflicted' ? persistence.current?.revision : null).toBe(5n);
    });

    await waitFor(() =>
      expect(screen.queryByTestId('persistence-remote-refused')).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('persistence-accept-remote')).toBeVisible();
  });

  /**
   * Refusing is not a failure of the Space app: the local work is intact and the
   * conflict is still the session's state, so the page that owns both has to
   * stay. Reporting through the failure panel would unmount the whole tree,
   * leaving the author reading why their unsaved work could not be replaced on
   * a screen that no longer showed it — and no control to do anything else.
   */
  it('keeps the conflicted Space on screen when it refuses the remote snapshot', async () => {
    await refusedRemote();

    expect(within(screen.getByTestId('command-dock')).getByText('Local space')).toBeVisible();
    // Awaited because placement is asynchronous — the Resource arrives with the
    // placement, not with the mount.
    expect(
      await screen.findByRole('heading', { name: 'Local resource', hidden: true }),
    ).toBeVisible();
    expect(screen.getByTestId('persistence-accept-remote')).toBeVisible();
    expect(screen.queryByTestId('space-app-failure')).not.toBeInTheDocument();
  });
});

describe('Space app permanent save refusal', () => {
  it('explains the server refusal and returns the author to their local work', async () => {
    const local = snapshot('Local space', 'Local resource', 10, 20);
    const control = new MemorySpaceBackendTestControl();
    control.queueResult({
      kind: 'permanent-failure',
      code: 'invalid-commit',
    });
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [], control),
      {
        snapshot: local,
        revision: 3n,
        exportedRevision: null,
      },
    );
    session.submit(local);
    await waitFor(() => expect(session.getState().persistence.kind).toBe('rejected'));

    let view: RenderResult | undefined;
    mountSpace(
      {
        id: runtime(local).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => {
        if (view === undefined) view = render(app);
        else view.rerender(app);
      },
    );

    expect(screen.getByRole('alertdialog', { name: 'Changes couldn’t be saved' })).toBeVisible();
    // The code's sentence: ADR 0057 leaves the wording to the application.
    expect(screen.getByText('These changes are not in a form the server can store.')).toBeVisible();

    fireEvent.click(screen.getByTestId('persistence-rejection-continue'));

    await waitFor(() =>
      expect(
        screen.queryByRole('alertdialog', { name: 'Changes couldn’t be saved' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Persistence rejected' })).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Local resource' })).toBeVisible();
    expect(session.getState().persistence.kind).toBe('rejected');
  });
});

describe('Space app failure reporting', () => {
  it('opens an addressed Graph as navigation context without editing the Space', async () => {
    const addressed = {
      ...snapshot('Space', 'Resource', 10, 20),
      document: {
        ...snapshot('Space', 'Resource', 10, 20).document,
        maps: snapshot('Space', 'Resource', 10, 20).document.maps?.map((m) => ({
          ...m,
          graphs: [...m.graphs, { id: GRAPH_ID, title: 'Addressed', edges: [] }],
        })),
      },
    };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID),
      {
        snapshot: addressed,
        revision: 0n,
        exportedRevision: null,
      },
    );

    mountSpace(
      {
        id: runtime(addressed).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
      {
        selection: MAP_ID,
        resourceId: null,
        graphId: GRAPH_ID,
        presentationResourceId: null,
      },
    );

    await screen.findByTestId('selected-canvas');
    expect(presentControl('Addressed')).toBeVisible();
    expect(session.getState().working).toEqual(addressed);
  });

  /**
   * A refused clipboard write is reported, and where depends on which surface
   * asked.
   *
   * The **standing alert** is the report both surfaces share: it is pinned in
   * the shell, over a canvas nothing covers, so it is visible at every width.
   *
   * The **item's own label** is drawn on the Resource rail, and only there: that
   * menu is on the canvas, over the Resource, so a reader following it is not
   * looking at the shell's corner. The Dock's Graph menu is chrome beside the
   * alert and needs no second voice — see `CommandDockMapGraph.tsx`.
   *
   * Asserted through `role="alert"`, because the notice really is in the
   * accessibility tree while either menu is open: Base UI's dropdown menu is
   * **not** modal — `MenuPopup` passes `modal: isContextMenu` — so it hides
   * nothing outside the popup.
   */
  it.each([
    {
      entity: 'Actions for Resource Resource',
      command: (accessibleName: string) =>
        accessibleName.startsWith('Copy link to Resource in Map'),
      reportsInPlace: true,
    },
    {
      entity: 'Actions for Resource Resource',
      command: (accessibleName: string) =>
        accessibleName.startsWith('Copy link to Resource') && !accessibleName.includes('Map'),
      reportsInPlace: true,
    },
    { entity: 'Active Graph: Graph', command: /^Copy link/, reportsInPlace: false },
  ])(
    'reports a rejected clipboard write from $entity $command without unmounting the Space',
    async ({ entity, command, reportsInPlace }) => {
      const valid = snapshot('Space', 'Resource', 10, 20);
      const { spaceSession: session, spaceResources } = openTestSpace(
        new MemorySpaceBackend(SPACE_ID),
        {
          snapshot: valid,
          revision: 0n,
          exportedRevision: null,
        },
      );
      const clipboardFailure = new Error('Clipboard permission denied');
      const previousClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: vi.fn().mockRejectedValue(clipboardFailure) },
      });

      try {
        mountSpace(
          {
            id: runtime(valid).id,
            session,
            app: composeApp({ spaceSession: session }),
            spaceResources,
          },
          (app) => render(app),
          {
            selection: MAP_ID,
            resourceId: RESOURCE_ID,
            graphId: null,
            presentationResourceId: null,
          },
          // The location the Resource is addressed from: `openPath` composes the
          // opening from the same pathname the browser location then follows,
          // so the two agree in production and have to agree here.
          recordingHistory(
            productDestinationPath({
              kind: 'map-resource',
              spaceId: SPACE_ID,
              mapId: MAP_ID,
              resourceId: RESOURCE_ID,
            }),
          ),
        );

        fireEvent.click(await screen.findByRole('button', { name: entity }));
        fireEvent.click(await screen.findByRole('menuitem', { name: command }));

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Link not copied');
        expect(alert).toHaveTextContent('The browser refused clipboard access.');
        expect(within(screen.getByTestId('command-dock')).getByText('Space')).toBeInTheDocument();

        // The command did not do what its label says, so a rail item does not
        // say it did — it reads the failure in place, over the Resource the reader
        // is looking at. Either way nothing anywhere claims it was copied.
        if (reportsInPlace) {
          expect(await screen.findByRole('menuitem', { name: /^Not copied/ })).toBeVisible();
        }
        expect(screen.queryByRole('menuitem', { name: /^Copied/ })).not.toBeInTheDocument();
      } finally {
        if (previousClipboard === undefined) Reflect.deleteProperty(navigator, 'clipboard');
        else Object.defineProperty(navigator, 'clipboard', previousClipboard);
      }
    },
  );

  /**
   * **A standing report is put away by the reader, not by the next command.**
   *
   * The notice slot is pinned over the canvas *above* the Command Dock — a
   * report drawn behind the furniture it reports for is not a report — and the
   * Dock moves between twelve slots, so at every top slot the two share a
   * corner and the report wins hit testing (`e2e/dock-interactions.spec.ts`).
   * Four of these clear on the next corresponding command and the Space command
   * break clears only when the next switch or exit is attempted, from the Space
   * menu on the bar underneath it. So without a dismissal the reader can be left
   * pressing a control the last failure is sitting on.
   *
   * `AlertAction` is the shared `Alert`'s own slot for exactly this, already
   * spent on Retry by the persistence notice. What is pinned here is that
   * dismissing is *acknowledgement*: the report goes and the Space is untouched.
   */
  it('puts a standing clipboard failure away when the reader dismisses it', async () => {
    const valid = snapshot('Space', 'Resource', 10, 20);
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID),
      {
        snapshot: valid,
        revision: 0n,
        exportedRevision: null,
      },
    );
    const previousClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('Clipboard permission denied')) },
    });

    try {
      mountSpace(
        {
          id: runtime(valid).id,
          session,
          app: composeApp({ spaceSession: session }),
          spaceResources,
        },
        (app) => render(app),
      );

      openGraphMenu('Graph');
      fireEvent.click(await screen.findByRole('menuitem', { name: /^Copy link/ }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Link not copied');
      // The menu the command was pressed in, dismissed the way a reader
      // dismisses it — the report is what stands, not the surface behind it.
      fireEvent.keyDown(document.body, { key: 'Escape' });

      fireEvent.click(screen.getByRole('button', { name: 'Dismiss: Link not copied' }));

      await waitFor(() => expect(screen.queryByText('Link not copied')).toBeNull());
      expect(session.getState().working).toEqual(valid);
    } finally {
      if (previousClipboard === undefined) Reflect.deleteProperty(navigator, 'clipboard');
      else Object.defineProperty(navigator, 'clipboard', previousClipboard);
    }
  });

  /**
   * Composition happens in Open Spaces, so `createApp` performs no domain
   * intake. What it does before there is a tree is read the
   * session's working Space to open an addressed Graph, and that throws on a
   * snapshot that has since stopped loading. What is pinned is that
   * `mountSpaceApp` reports it rather than throwing at its caller and leaving a
   * blank page — and that it logs, because unlike the boundary below, which
   * React traces for us, nothing else would say what threw.
   */
  it('names a working snapshot that stopped loading instead of blanking the page', () => {
    const valid = snapshot('Space', 'Resource', 10, 20);
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID),
      {
        snapshot: valid,
        revision: 0n,
        exportedRevision: null,
      },
    );
    const app = composeApp({ spaceSession: session });
    // Written straight onto the session, past the validation every authoring
    // path performs first: reaching this state means an invariant has already
    // broken, which is what the guard is a backstop for.
    session.submit(withDanglingGraph(valid, valid.document.title));
    // React reports a boundary-caught error to `console.error` as well as to the
    // boundary. The report is the point; the duplicate is noise this test owns.
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    // `mountSpaceApp` directly, and nothing following: the browser's location
    // follows a Space Open Spaces has validated, and this composition never
    // was one. What is pinned here is the mount, not the location.
    expect(() =>
      mountSpaceApp(
        { id: runtime(valid).id, session, app, spaceResources },
        createBrowserLocation(recordingHistory(), { navigationHold: () => 'none' }),
        (view) => {
          render(view);
        },
        { selection: MAP_ID, resourceId: null, graphId: GRAPH_ID, presentationResourceId: null },
      ),
    ).not.toThrow();

    expect(screen.getByTestId('space-app-failure')).toHaveTextContent(MISSING_RESOURCE_ID);
    expect(screen.getByRole('heading', { name: 'Unable to open this space' })).toBeVisible();
    expect(reported).toHaveBeenCalledWith('Composing the Space app failed', expect.any(Error));
  });

  /**
   * The other path to the same sentence, and the one the error boundary itself
   * is for: a Space app that composed and mounted, whose snapshot then stops
   * passing intake under it. `App` re-derives the whole aggregate on every
   * render, so the throw lands in the boundary rather than in `mountSpaceApp`.
   */
  it('names a working snapshot that stops loading under a mounted Space app', () => {
    const valid = snapshot('Space', 'Resource', 10, 20);
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID),
      {
        snapshot: valid,
        revision: 0n,
        exportedRevision: null,
      },
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mountSpace(
      {
        id: runtime(valid).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => {
        render(app);
      },
    );

    // Written straight onto the session, past the validation every authoring
    // path performs first: reaching this state means an invariant has already
    // broken, and what is pinned is that it reports rather than blanking.
    act(() => {
      session.submit(withDanglingGraph(valid, valid.document.title));
    });

    expect(screen.getByTestId('space-app-failure')).toHaveTextContent(MISSING_RESOURCE_ID);
    expect(screen.getByRole('heading', { name: 'Unable to open this space' })).toBeVisible();
  });
});

/**
 * The Resources list is a Popover, so these assert that it is *mounted* rather than
 * that it is visible: Base UI's Positioner holds a popup at `opacity: 0` until
 * it has measured its anchor, and jsdom answers every measurement with zeroes,
 * so `toBeVisible` can never pass here for any popover in the tree. The visibility half of
 * this evidence is the Ladle behaviour test, which runs in a real browser.
 */
describe('Space app Resources list', () => {
  it('opens an accessible empty list for a zero-Resource Space, and creates in it', async () => {
    const seeded = snapshot('Space', 'Resource', 10, 20);
    const empty: SpaceSnapshot = {
      ...seeded,
      resources: [],
      document: {
        ...seeded.document,
        maps: seeded.document.maps?.map((m) => ({ ...m, positions: {} })),
      },
    };
    const stored = { snapshot: empty, revision: 1n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );

    mountSpace(
      {
        id: runtime(empty).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    // Opened by the press, because nothing opens it for the reader: first-load
    // initialization authors the Map and announces nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
    expect(screen.getByRole('dialog', { name: 'Resources' })).toHaveTextContent(
      'This Space has no Resources yet. Create one from the Dock.',
    );
    expect(unavailable(createResourceControl())).toBe(false);
    createResource('Markdown Resource');
    expect(session.getState().working.resources).toHaveLength(1);
    // The canvas draws the created Resource, and the Edit is saved.
    expect(await screen.findByLabelText('Resource Resource 1')).toBeInTheDocument();
    await settled(session);
  });

  /**
   * **Add Map opens nothing, and the author continues in the name.**
   *
   * What an author does with a brand-new Map is say what it is for — `Map 1`
   * is a placeholder nobody wants — and a list that appears in response to a
   * creation is furniture arriving unasked.
   */
  it('adds an empty selected Map, opens no list, and puts the caret in its name', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );

    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );
    // The Edit is withdrawn until the canvas has a placement to edit against,
    // and so is the rename the continuation lands on. Waited for on the name
    // rather than by reopening the menu: a Base UI menu returns focus to its
    // trigger in a microtask after it closes, so a poll that opened and
    // dismissed this one would leave that return in flight across the press
    // under test and steal the caret from the editor it opens.
    await waitUntilMapContinuationReady();

    newMap('Map');

    expect(session.getState().working.document.maps).toHaveLength(2);
    expect(session.getState().working.document.maps?.[1]?.positions).toEqual({});
    expect(session.getState().working.document.maps?.[1]?.graphs).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: 'Resources' })).not.toBeInTheDocument();

    // The Edit lands on the press; the Dock continues in the name once Map
    // authoring answers the completion, which is a promise.
    const editor = await screen.findByRole('textbox', { name: 'Map name' });
    expect(editor).toHaveValue('Map 1');
    await waitFor(() => expect(editor).toHaveFocus());
  });

  /**
   * **The name discloses; Rename is a command in the list.**
   *
   * Switching is the frequent act and renaming the rare one, so the word and
   * the chevron are one disclosure and Rename sits with the other commands on
   * each identity.
   */
  it('opens each identity list from the name and begins rename from the menu', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );
    await waitUntilMapContinuationReady();

    for (const { testId, editor, title } of [
      { testId: 'space-title', editor: 'Space name', title: 'Space' },
      { testId: 'selected-canvas', editor: 'Map name', title: 'Map' },
      { testId: 'active-graph', editor: 'Graph name', title: 'Graph' },
    ] as const) {
      fireEvent.click(screen.getByTestId(testId));

      expect(screen.queryByRole('textbox', { name: editor })).toBeNull();
      expect(screen.getByRole('menu')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));

      const field = screen.getByRole('textbox', { name: editor });
      expect(field).toHaveValue(title);
      expect(field).toHaveFocus();
      fireEvent.keyDown(field, { key: 'Escape' });
    }
  });

  /**
   * The menu's Edits are withdrawn wherever the chrome title edit is, and a
   * resolved placement is one of that condition's terms
   * (`authoringAvailability`'s `editable` fact).
   *
   * Before the strategy has placed anything there is no projected canvas, which
   * is the state the placeholder above announces. Offering Rename there is
   * offering an item that does nothing — the effect that discards a draft begun
   * against a disabled edit runs on the same render — and offering Delete
   * Map there runs a real Edit against a Space with nothing drawn. The copy
   * command stays, because an address is a fact about the entity rather than an
   * Edit.
   *
   * Asserted synchronously, because that is the whole of the window: awaiting
   * anything at all lets the strategy settle and the Edits come back.
   */
  it('withholds a menu’s Edits until the canvas has a placement to edit', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );

    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    expect(screen.getByRole('status')).toHaveTextContent('Arranging…');
    // The Map's Edits are withdrawn and its address is not. The name is
    // the disclosure, so switching stays reachable; Rename is the command that
    // is unavailable — present rather than missing, exactly as Delete is,
    // because a control that disappears teaches nothing about why.
    expect(unavailable(identityRenameItem('selected-canvas'))).toBe(true);
    expect(unavailable(screen.getByRole('menuitem', { name: 'Delete Map' }))).toBe(true);
    const create = screen.getByRole('menuitem', { name: 'New Map' });
    expect(unavailable(create)).toBe(true);
    fireEvent.click(create);
    await waitFor(() => expect(session.getState().working.document.maps).toHaveLength(1));
    expect(screen.queryByRole('textbox', { name: 'Map name' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: /^Copy link/ })).toBeInTheDocument();
    fireEvent.keyDown(create, { key: 'Escape' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Map: Map' })).toHaveFocus());

    // Left settling rather than abandoned mid-placement: the strategy resolves
    // against an unmounted tree otherwise, and the Edits it restores are the
    // other half of the rule.
    await waitUntilMapContinuationReady();
  });

  /**
   * **A rename cannot outlive the resource it is renaming, and ending it is not a
   * render-time job.**
   *
   * The Dock draws one name cluster and moves it between Maps rather than
   * unmounting it, so a Map changing under a live editor would leave the
   * caret in a field editing something the reader has already left. The editor
   * is closed by a render-time transition for that reason — but closing it also
   * tells the App a chrome rename has ended, and a *parent's* state cannot be
   * written from a child's render body. React says so out loud, and the state
   * it withdraws is what gates Present, Create Resource and every entity Edit.
   */
  it('ends a live Map rename when the Map changes, without writing to the App during render', async () => {
    const reported = vi.spyOn(console, 'error');
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    await waitUntilMapContinuationReady();
    newMap('Map');
    const created = (await screen.findByRole('textbox', { name: 'Map name' })).getAttribute(
      'value',
    );
    if (created === null || created === '') {
      throw new Error('New Map left no name');
    }
    await beginRename('selected-canvas');
    await screen.findByRole('textbox', { name: 'Map name' });

    // Back onto the first Map with the caret still in the field.
    openMapMenu(created);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Map' }));

    expect(screen.queryByRole('textbox', { name: 'Map name' })).toBeNull();
    expect(screen.getByTestId('selected-canvas')).toHaveTextContent('Map');
    // The Map it lands on is placed afresh, and nothing writes to the App
    // across that either.
    await waitUntilMapContinuationReady();
    await settled(session);
    expect(reported.mock.calls.flat().join(' ')).not.toContain('Cannot update a component');
  });

  /**
   * **Where the caret goes when a chrome rename ends.**
   *
   * The editor *replaces* the name it was opened from rather than expanding
   * inside it, so ending the rename unmounts the element holding the caret.
   * Unless something returns it, the caret falls to `document.body` and the
   * next Tab restarts from the top of the document. `InlineTitleEditor` calls
   * `onReturnFocus` from its own Enter and Escape handlers for exactly this;
   * no continuation target such as `layout-header` returns it on the editor's
   * behalf.
   */
  it('returns the caret to the name it was opened from when a Map rename ends', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    await beginRename('selected-canvas');
    const editor = await screen.findByRole('textbox', { name: 'Map name' });
    fireEvent.change(editor, { target: { value: 'Workshop' } });
    fireEvent.keyDown(editor, { key: 'Enter' });

    const name = screen.getByTestId('selected-canvas');
    expect(name).toHaveTextContent('Workshop');
    expect(document.activeElement).toBe(name);
    await settled(session);
    expect(document.activeElement).toBe(name);
  });

  /**
   * **A rename the reader ended by leaving does not pull them back.**
   *
   * `InlineTitleEditor` completes on blur as well as on Enter, and only the
   * keyboard exits call `onReturnFocus` — because only they leave the caret
   * with nowhere to be. A blur completion is the reader already putting the
   * caret somewhere they chose, and returning it to the name is taking focus
   * rather than giving it back. The Sidebar spent its continuation from
   * `onReturnFocus` alone for this reason; wiring the same ending into
   * `onComplete` reinstated the theft with the commit as its cover.
   */
  it('leaves the caret where the reader put it when a Map rename ends by blur', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    await beginRename('selected-canvas');
    const editor = await screen.findByRole('textbox', { name: 'Map name' });
    fireEvent.change(editor, { target: { value: 'Workshop' } });

    // Somewhere else the reader has chosen — the canvas in the product, any
    // focusable element here, because what is pinned is that the Dock does not
    // take it back rather than which element holds it.
    // Moving focus is what blurs the editor, so the move is the reader's
    // operation and is owned as one.
    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    act(() => {
      elsewhere.focus();
    });

    const name = await screen.findByTestId('selected-canvas');
    expect(name).toHaveTextContent('Workshop');
    expect(document.activeElement).toBe(elsewhere);
    await settled(session);
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  /**
   * **One name in the bar is being renamed, or none is.**
   *
   * A blank name is refused and `InlineTitleEditor` holds a refused draft open
   * and editable, so a Map rename can still be running while the reader
   * presses the Graph name beside it — the availability rule that stops a
   * *second* Rename beginning reads `editingChromeTitle`, and the name control
   * deliberately does not, because withdrawing it would draw the live editor's
   * own name as a static label.
   *
   * So the second press is reachable, and what it must not do is leave two
   * editors standing over one bar. The exclusivity is the disclosure's, one
   * step along: at most one open id under the whole row, and whichever control
   * opens next clears whatever was open.
   */
  it('leaves one Dock name editor standing when a second rename is begun over a live one', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    await beginRename('selected-canvas');
    const mapEditor = await screen.findByRole('textbox', { name: 'Map name' });
    fireEvent.change(mapEditor, { target: { value: '' } });
    fireEvent.keyDown(mapEditor, { key: 'Enter' });
    expect(screen.getByRole('textbox', { name: 'Map name' })).toBeInTheDocument();

    await beginRename('active-graph');

    expect(screen.getAllByRole('textbox', { name: /^(Map|Graph) name$/ })).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Graph name' })).toBeInTheDocument();
  });

  /**
   * A refused Dock Map rename is answered twice, each by its owner: the
   * editor holds the draft open on the sentence, and command outcomes hold the
   * report as "Map unchanged" until it is dismissed.
   *
   * Refused through a spy on Space Authoring, because the Dock answers a
   * blank name itself and every other refusal of `renamed-map` is a race no
   * mount can stage.
   */
  it('holds a refused Dock Map rename open and reports it as Map unchanged', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    const app = composeApp({ spaceSession: session });
    const complete = app.authoring.complete;
    vi.spyOn(app.authoring, 'complete').mockImplementation((target, completion) =>
      completion.kind === 'renamed-map'
        ? { kind: 'refused', refusal: { code: 'map-not-found' } }
        : complete(target, completion),
    );
    mountSpace({ id: runtime(base).id, session, app, spaceResources }, (view) => render(view));

    await beginRename('selected-canvas');
    const mapEditor = await screen.findByRole('textbox', { name: 'Map name' });
    fireEvent.change(mapEditor, { target: { value: 'Renamed' } });
    fireEvent.keyDown(mapEditor, { key: 'Enter' });

    expect(screen.getByRole('textbox', { name: 'Map name' })).toHaveValue('Renamed');
    expect(screen.getByRole('textbox', { name: 'Map name' })).toHaveAccessibleDescription(
      'This Map is no longer part of the Space.',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss: Map unchanged' }));
    await waitFor(() => expect(screen.queryByText('Map unchanged')).not.toBeInTheDocument());
    expect(screen.getByRole('textbox', { name: 'Map name' })).toHaveValue('Renamed');
    expect(session.getState().working.document.maps?.[0]?.title).toBe(
      base.document.maps?.[0]?.title,
    );
  });

  /**
   * A refused Dock Graph rename is answered twice, each by its owner, as a
   * Map rename is: the editor holds the draft open on the sentence, and
   * command outcomes hold the report as "Graph unchanged" until it is
   * dismissed.
   */
  it('holds a refused Dock Graph rename open and reports it as Graph unchanged', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    const app = composeApp({ spaceSession: session });
    const complete = app.authoring.complete;
    vi.spyOn(app.authoring, 'complete').mockImplementation((target, completion) =>
      completion.kind === 'renamed-graph'
        ? { kind: 'refused', refusal: { code: 'graph-not-owned' } }
        : complete(target, completion),
    );
    mountSpace({ id: runtime(base).id, session, app, spaceResources }, (view) => render(view));

    await beginRename('active-graph');
    const graphEditor = await screen.findByRole('textbox', { name: 'Graph name' });
    fireEvent.change(graphEditor, { target: { value: 'Renamed' } });
    fireEvent.keyDown(graphEditor, { key: 'Enter' });

    expect(screen.getByRole('textbox', { name: 'Graph name' })).toHaveValue('Renamed');
    expect(screen.getByRole('textbox', { name: 'Graph name' })).toHaveAccessibleDescription(
      'That Graph is not one this Map owns.',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss: Graph unchanged' }));
    await waitFor(() => expect(screen.queryByText('Graph unchanged')).not.toBeInTheDocument());
    expect(screen.getByRole('textbox', { name: 'Graph name' })).toHaveValue('Renamed');
  });

  /**
   * SR-68, shown as UI-50 says. Both hosts refuse a commit holding a lone
   * surrogate, so Space Authoring refuses the title, and the name's editor
   * keeps the draft and focus with the reason describing it.
   */
  it.each([
    { testId: 'space-title', editor: 'Space name' },
    { testId: 'selected-canvas', editor: 'Map name' },
    { testId: 'active-graph', editor: 'Graph name' },
  ] as const)(
    'keeps a $editor holding a lone surrogate open with its reason, and commits nothing',
    async ({ testId, editor }) => {
      const base = snapshot('Space', 'Resource', 10, 20);
      const stored = { snapshot: base, revision: 0n, exportedRevision: null };
      const { spaceSession: session, spaceResources } = openTestSpace(
        new MemorySpaceBackend(SPACE_ID, [stored]),
        stored,
      );
      const app = composeApp({ spaceSession: session });
      mountSpace({ id: runtime(base).id, session, app, spaceResources }, (view) => render(view));
      const before = session.getState().working;

      await beginRename(testId);
      const field = await screen.findByRole('textbox', { name: editor });
      fireEvent.change(field, { target: { value: 'Plan \ud83d' } });
      fireEvent.keyDown(field, { key: 'Enter' });

      const held = screen.getByRole('textbox', { name: editor });
      expect(held).toHaveValue('Plan \ud83d');
      expect(held).toHaveFocus();
      expect(held).toHaveAccessibleDescription(
        'This title holds a character that cannot be saved. Remove it and try again.',
      );
      expect(session.getState().working).toBe(before);
      expect(session.getState().persistence.kind).toBe('settled');
    },
  );

  /**
   * A refused Dock New Map is reported as "Map not created" by command
   * outcomes, and the caret stays where it was: the Dock continues in a name
   * only after a completed creation.
   *
   * Refused through a spy on Space Authoring, because `created-map` has no
   * refusal a mount can stage.
   */
  it('reports a refused Dock New Map as Map not created and opens no name', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    const app = composeApp({ spaceSession: session });
    const complete = app.authoring.complete;
    vi.spyOn(app.authoring, 'complete').mockImplementation((target, completion) =>
      completion.kind === 'created-map'
        ? { kind: 'refused', refusal: { code: 'map-not-found' } }
        : complete(target, completion),
    );
    mountSpace({ id: runtime(base).id, session, app, spaceResources }, (view) => render(view));
    await waitUntilMapContinuationReady();

    newMap('Map');

    const notice = await screen.findByRole('button', { name: 'Dismiss: Map not created' });
    expect(screen.getByText('This Map is no longer part of the Space.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Map name' })).toBeNull();
    expect(session.getState().working.document.maps).toHaveLength(1);
    fireEvent.click(notice);
    await waitFor(() => expect(screen.queryByText('Map not created')).not.toBeInTheDocument());
  });

  /**
   * A refused Dock Delete Map is reported as "Map not deleted" by command
   * outcomes, and the canvas stays on the Map it showed.
   *
   * Refused through a spy on the Space Resource lifecycle, because its
   * refusals are races or recovery states no mount can stage.
   */
  it('clears a refused Dock Delete Map notice when another Map is selected', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    const app = composeApp({ spaceSession: session });
    // A second Map, selected, so Delete is available on it.
    expect(app.authoring.complete(CANVAS, { kind: 'created-map' }).kind).toBe('completed');
    const selected = app.navigation.getState().selectedMapId;
    const title = app.currentSpace().lookup.map(selected)?.map.title ?? '';
    vi.spyOn(spaceResources, 'deleteMap').mockResolvedValue({
      kind: 'refused',
      refusal: { code: 'map-not-found', mapId: selected },
    });
    mountSpace({ id: runtime(base).id, session, app, spaceResources }, (view) => render(view));
    await waitUntilMapContinuationReady();

    openMapMenu(title);
    fireEvent.click(await screen.findByRole('menuitem', { name: `Delete ${title}` }));
    confirmDeletion(`Delete “${title}” from this Space?`);

    const notice = await screen.findByRole('button', { name: 'Dismiss: Map not deleted' });
    expect(screen.getByText('This Map is no longer part of the Space.')).toBeInTheDocument();
    expect(session.getState().working.document.maps).toHaveLength(2);
    expect(screen.getByTestId('selected-canvas')).toHaveTextContent(title);

    act(() => app.navigation.selectMap(MAP_ID));
    await waitFor(() => expect(notice).not.toBeInTheDocument());
    expect(screen.getByTestId('selected-canvas')).toHaveTextContent('Map');
    expect(session.getState().working.document.maps).toHaveLength(2);
  });

  /**
   * **What the bar reports and what the bar draws are one answer.**
   *
   * A live chrome rename withdraws Create Resource, Present, Delete Resource and the
   * canvas's own title editing, because each of those re-derives the canvas or
   * takes the caret from under the editor. The case that can pull the two
   * apart: with a blank Map draft still refusing, a Graph rename begun and then
   * abandoned with Escape must not report the *bar* as idle and hand the
   * commands back underneath an editor that is still on screen.
   *
   * The claim is the coupling rather than either half of it: the bar is free
   * to end the first rename or to keep it — what it may not do is disagree
   * with itself. Create Resource is the one asserted: it reads `addResource`, which
   * carries `editingChromeTitle` and nothing else about this Space, while
   * Present here is withheld anyway for a Graph with no Edges to traverse.
   */
  it('withdraws Create Resource for as long as a Dock name editor is standing', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    await beginRename('selected-canvas');
    const mapEditor = await screen.findByRole('textbox', { name: 'Map name' });
    fireEvent.change(mapEditor, { target: { value: '' } });
    fireEvent.keyDown(mapEditor, { key: 'Enter' });
    expect(unavailable(createResourceControl())).toBe(true);

    await beginRename('active-graph');
    const graphEditor = await screen.findByRole('textbox', { name: 'Graph name' });
    fireEvent.keyDown(graphEditor, { key: 'Escape' });

    const standing = screen.queryAllByRole('textbox', { name: /^(Map|Graph) name$/ }).length > 0;
    expect(unavailable(createResourceControl())).toBe(standing);
  });

  /**
   * **New Map must land its rename once the name control is activatable again.**
   *
   * The press is valid while the canvas is editable; selecting the new empty
   * Map clears the projection and withdraws rename until placement returns.
   * A continuation that spends on a suppressed click on the withdrawn control
   * leaves no editor and strands the caret on `document.body` when the menu
   * suppresses focus restoration.
   */
  it('opens the new Map name editor once rename is available after creation, without stranding focus', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );

    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    await waitFor(() => expect(unavailable(screen.getByTestId('selected-canvas'))).toBe(false));
    openMapMenu('Map');
    fireEvent.click(screen.getByRole('menuitem', { name: 'New Map' }));

    const editor = await screen.findByRole('textbox', { name: 'Map name' });
    await waitFor(() => expect(document.activeElement).toBe(editor));
    expect(document.activeElement).not.toBe(document.body);
  });

  /**
   * **The last Map cannot be deleted, and the Dock says so before the press.**
   *
   * ADR 0079 keeps a Space on at least one Map. The Dock draws the command
   * present and unavailable — a control that disappears teaches nothing about why,
   * and one that refuses every time teaches it a press too late. So what is
   * pinned here is the availability, and then the ordinary lifecycle once a
   * second Map exists: rename in place, delete, and the selection landing
   * back on what is left.
   */
  it('withholds Delete from the last Map and runs the lifecycle once there are two', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const stored = { snapshot: base, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );

    mountSpace(
      {
        id: runtime(base).id,
        session,
        app: composeApp({ spaceSession: session }),
        spaceResources,
      },
      (app) => render(app),
    );

    openMapMenu('Map');
    expect(unavailable(screen.getByRole('menuitem', { name: 'Delete Map' }))).toBe(true);
    // Dismissed and settled before the creation. A Base UI menu returns focus to
    // its trigger in a microtask after it closes, so a close left in flight
    // across the next press lands on the trigger *after* New Map has opened
    // the new Map's name editor — blurring an editor whose blur completes.
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    // Add Map continues in the new Map's name, so the editor is already
    // open and there is no second gesture to begin the rename with.
    newMap('Map');
    const editor = await screen.findByRole('textbox', { name: 'Map name' });
    await waitFor(() => expect(editor).toHaveFocus());
    fireEvent.change(editor, { target: { value: 'Workshop' } });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(screen.getByTestId('selected-canvas')).toHaveTextContent('Workshop');

    // The rename replaced the placement, and a menu's Edits are withdrawn until
    // the canvas has one to edit against.
    await waitUntilMapContinuationReady();
    openMapMenu('Workshop');
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete Workshop' }));
    expect(session.getState().working.document.maps).toHaveLength(2);
    confirmDeletion('Delete “Workshop” from this Space?');
    await waitFor(() => expect(session.getState().working.document.maps).toHaveLength(1));
    expect(session.getState().working.resources).toEqual(base.resources);
    expect(screen.getByTestId('selected-canvas')).toHaveTextContent('Map');
  });

  it('keeps the Resources list closed after the reader closes it, even once the Space gains another Resource', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const local: SpaceSnapshot = {
      ...base,
      resources: [
        ...base.resources,
        {
          id: OUTSIDE_RESOURCE_ID,
          document: {
            title: 'Outside resource',
            kind: 'markdown',
            content: { url: EMPTY_ASSET_REF },
          },
        },
      ],
    };
    const stored = { snapshot: local, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );

    mountSpace(
      {
        id: runtime(local).id,
        session,
        app: composeApp({ spaceSession: session, selection: MAP_ID }),
        spaceResources,
      },
      (app) => render(app),
      {
        selection: MAP_ID,
        resourceId: OUTSIDE_RESOURCE_ID,
        graphId: null,
        presentationResourceId: null,
      },
      // The Resource is in no Map, so the address that names it is the canonical
      // one — which opens the Space's default Map, the one selected here.
      recordingHistory(
        productDestinationPath({
          kind: 'resource',
          spaceId: SPACE_ID,
          resourceId: OUTSIDE_RESOURCE_ID,
        }),
      ),
    );

    expect(screen.getByRole('button', { name: 'Add Outside resource to Map' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
    expect(
      screen.queryByRole('button', { name: 'Add Outside resource to Map' }),
    ).not.toBeInTheDocument();

    await waitFor(() => expect(unavailable(createResourceControl())).toBe(false));
    const before = session.getState().working.resources.length;
    createResource('Markdown Resource');
    expect(session.getState().working.resources.length).toBe(before + 1);

    // The creation continues in the new Resource's title once the canvas draws
    // it, and the list stays closed across that and the save.
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Resource title' })).toHaveFocus(),
    );
    await settled(session);
    expect(
      screen.queryByRole('button', { name: 'Add Outside resource to Map' }),
    ).not.toBeInTheDocument();
  });

  /**
   * A chrome title draft belongs to the Map it was begun on, and a Back that
   * lands on another Map discards it.
   *
   * The Graph subject is the demanding one: Graph rows are the selected
   * Map's, so the arrival unmounts the row the draft was begun on. A draft
   * outliving that has no editor left to cancel it and still withdraws Add
   * Resource, Present, Delete Resource and every entity menu's Edits.
   *
   * `useDockRenaming` records the subject a rename was begun on and discards
   * the draft when the name it is renaming comes to name a different subject,
   * or when the replacement epoch advances. The arrival changes both the
   * selected Map and the Active Graph, so the subject check discards the draft
   * whether it was begun on the Map's name or the Graph's.
   */
  it('discards an open chrome title draft when a Back moves to another Map', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const local: SpaceSnapshot = {
      ...base,
      document: {
        ...base.document,
        maps: [
          ...(base.document.maps ?? []),
          {
            id: OTHER_MAP_ID,
            title: 'Other Map',
            kind: 'positioned',
            // The Resource is placed here too, so this Map stays editable: an
            // empty Map withdraws chrome editing on its own and would clear
            // the draft for a reason that has nothing to do with the arrival.
            positions: { [RESOURCE_ID]: { x: 40, y: 50 } },
            graphs: [{ id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] }],
          },
        ],
      },
    };
    const stored = { snapshot: local, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    const history = recordingHistory(
      productDestinationPath({ kind: 'map', spaceId: SPACE_ID, mapId: MAP_ID }),
    );

    mountSpace(
      {
        id: runtime(local).id,
        session,
        app: composeApp({ spaceSession: session, selection: MAP_ID }),
        spaceResources,
      },
      (app) => render(app),
      { selection: MAP_ID, resourceId: null, graphId: null, presentationResourceId: null },
      history,
    );

    // The Graph's name is renamed where it is drawn, exactly as the Map's is.
    await beginRename('active-graph');
    expect(await screen.findByRole('textbox', { name: 'Graph name' })).toBeVisible();
    expect(unavailable(createResourceControl())).toBe(true);

    act(() => {
      history.popTo(
        productDestinationPath({ kind: 'map', spaceId: SPACE_ID, mapId: OTHER_MAP_ID }),
      );
    });

    expect(await screen.findByTestId('selected-canvas')).toHaveTextContent('Other Map');
    expect(screen.queryByRole('textbox', { name: 'Graph name' })).not.toBeInTheDocument();
    expect(unavailable(createResourceControl())).toBe(false);
  });

  it('reveals the addressed Resource again in a newly adopted default Map that omits it, even though the same Resource was already addressed once', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const local: SpaceSnapshot = {
      ...base,
      document: {
        ...base.document,
        maps: [
          ...(base.document.maps ?? []),
          {
            id: OTHER_MAP_ID,
            title: 'Other Map',
            kind: 'positioned',
            positions: {},
            graphs: [{ id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] }],
          },
        ],
        // The canonical Resource link below resolves to the Space's default
        // Map, so this second navigation lands on the Map that omits
        // the Resource rather than the one it started on.
        defaultMap: OTHER_MAP_ID,
      },
    };
    const stored = { snapshot: local, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    const history = recordingHistory(
      productDestinationPath({
        kind: 'map-resource',
        spaceId: SPACE_ID,
        mapId: MAP_ID,
        resourceId: RESOURCE_ID,
      }),
    );

    mountSpace(
      {
        id: runtime(local).id,
        session,
        app: composeApp({ spaceSession: session, selection: MAP_ID }),
        spaceResources,
      },
      (app) => render(app),
      {
        selection: MAP_ID,
        resourceId: RESOURCE_ID,
        graphId: null,
        presentationResourceId: null,
      },
      history,
    );

    // Resource is a member of the selected Map, so there is nothing to reveal yet.
    expect(screen.queryByRole('button', { name: 'Add Resource to Map' })).not.toBeInTheDocument();

    // The second of the two mount tests, and the other direction: a Back the
    // injected History API reports has to reach Navigation and redraw. The
    // canonical Resource link carries no Map of its own — it opens wherever the
    // Space's default Map is, which is now the Map that omits this Resource.
    act(() => {
      history.popTo(
        productDestinationPath({ kind: 'resource', spaceId: SPACE_ID, resourceId: RESOURCE_ID }),
      );
    });

    expect(await screen.findByTestId('selected-canvas')).toHaveTextContent('Other Map');
    expect(await screen.findByRole('button', { name: 'Add Resource to Map' })).toBeVisible();
  });
});

/**
 * **A drop answers on the list the drag left, through `App`'s own wiring.**
 *
 * `ResourcesPopover.test.tsx` holds that a settlement handed out at dragstart
 * draws its sentence, and `SpaceCanvas.test.tsx` that a drop on the pane
 * reaches the drop callback; neither mounts the `App` that joins the two. This
 * is the join: a refused drop whose answer `App` discarded would pass both.
 */
describe('Space app Resources list drop', () => {
  it('shows a refused Resource drop on the list the drag started from', async () => {
    const base = snapshot('Space', 'Resource', 10, 20);
    const local: SpaceSnapshot = {
      ...base,
      resources: [
        ...base.resources,
        {
          id: OUTSIDE_RESOURCE_ID,
          document: {
            title: 'Outside resource',
            kind: 'markdown',
            content: { url: EMPTY_ASSET_REF },
          },
        },
      ],
    };
    const stored = { snapshot: local, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    const app = composeApp({
      spaceSession: session,
      selection: MAP_ID,
    });
    mountSpace({ id: runtime(local).id, session, app, spaceResources }, (view) => render(view));
    await waitFor(() => expect(unavailable(createResourceControl())).toBe(false));

    fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
    const list = screen.getByRole('dialog', { name: 'Resources' });
    const carried = new Map<string, string>();
    const types: string[] = [];
    const dataTransfer = {
      types,
      dropEffect: 'none',
      effectAllowed: 'none',
      setData: (type: string, value: string) => {
        carried.set(type, value);
        types.push(type);
      },
      getData: (type: string) => carried.get(type) ?? '',
    };
    fireEvent.dragStart(within(list).getByRole('button', { name: 'Add Outside resource to Map' }), {
      dataTransfer,
    });

    // The Resource joins the Map while the drag is in flight — another tab, a
    // press elsewhere — so the drop is refused as already placed.
    act(() => {
      app.authoring.complete(CANVAS, {
        kind: 'added-resource-to-map',
        resourceId: OUTSIDE_RESOURCE_ID,
        anchor: { x: 400, y: 20 },
      });
    });
    const pane = document.querySelector<HTMLElement>('.react-flow__pane');
    if (pane === null) throw new Error('No pane is drawn.');
    fireEvent.drop(pane, { dataTransfer });

    const alert = await within(list).findByRole('alert');
    expect(alert).toHaveTextContent('Resource not added');
    expect(alert).toHaveTextContent('This Resource is already in this Map.');
  });
});

/**
 * **The Dock and the canvas read one Map view: the canvas surface's.**
 *
 * `mapView` builds fresh arrays on every call, so a Dock fed by a second
 * derivation would draw equal lists from different objects, and nothing on the
 * screen could tell the two apart. The surface here answers a view whose
 * Resources list and memberships no derivation of the Space would produce —
 * one outside Resource withheld, the other's membership of its Map dropped —
 * so what the Dock draws says which objects it was handed. The Graph colour
 * is the projection's, which the Dock also reads off this view. The view's
 * Space carries a title the stored Space does not, and the canvas's HUD draws
 * it, so the canvas is observed reading the same answered view.
 */
describe('Space app Map reading', () => {
  it('draws the Dock and the canvas from one Map view', async () => {
    const UNPLACED_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-00000000000a');
    const base = snapshot('Space', 'Resource', 10, 20);
    const local: SpaceSnapshot = {
      ...base,
      resources: [
        ...base.resources,
        {
          id: OUTSIDE_RESOURCE_ID,
          document: {
            title: 'Outside resource',
            kind: 'markdown',
            content: { url: EMPTY_ASSET_REF },
          },
        },
        {
          id: UNPLACED_RESOURCE_ID,
          document: {
            title: 'Unplaced resource',
            kind: 'markdown',
            content: { url: EMPTY_ASSET_REF },
          },
        },
      ],
      document: {
        ...base.document,
        maps: [
          ...(base.document.maps ?? []),
          {
            id: OTHER_MAP_ID,
            title: 'Other Map',
            kind: 'positioned',
            positions: { [OUTSIDE_RESOURCE_ID]: { x: 40, y: 50 } },
            graphs: [{ id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] }],
          },
        ],
      },
    };
    const stored = { snapshot: local, revision: 0n, exportedRevision: null };
    const { spaceSession: session, spaceResources } = openTestSpace(
      new MemorySpaceBackend(SPACE_ID, [stored]),
      stored,
    );
    const composed = composeApp({
      spaceSession: session,
      selection: MAP_ID,
    });
    // One answered view per derived view, as `surface.view()` itself answers,
    // or the canvas's render loop never settles.
    const views = new WeakMap<MapView, MapView>();
    const surface: MapSurface = {
      ...composed.surface,
      view: () => {
        const derived = composed.surface.view();
        const known = views.get(derived);
        if (known !== undefined) return known;
        const answered: MapView = {
          ...derived,
          space: { ...derived.space, title: 'Answered Space' },
          projection: {
            ...derived.projection,
            colors: { ...derived.projection.colors, [OWNED_GRAPH_ID]: '#123456' },
          },
          resourcesOutsideMap: derived.resourcesOutsideMap.filter(
            (resource) => resource.id === OUTSIDE_RESOURCE_ID,
          ),
          membershipsOutsideMap: new Map(),
        };
        views.set(derived, answered);
        return answered;
      },
    };

    mountSpace(
      { id: runtime(local).id, session, app: { ...composed, surface }, spaceResources },
      (app) => render(app),
    );

    const read = surface.view();
    expect(read.resourcesOutsideMap.map((resource) => resource.title)).toEqual([
      'Outside resource',
    ]);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Resources' })).not.toBeDisabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
    const list = await screen.findByRole('dialog', { name: 'Resources' });
    const rows = within(list).getAllByRole('button', { name: /^Add .* to Map$/u });
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Add Outside resource to Map',
    ]);
    // No membership reaches the row, so it carries no description of one.
    expect(rows[0]).not.toHaveAttribute('aria-describedby');
    // Supporting evidence: the Graph glyph is drawn in the projection's colour.
    expect(screen.getByTestId('active-graph').querySelector('svg')?.style.stroke).toBe(
      'var(--graph-paint-123456, #123456)',
    );
    // The Space title is drawn off the same answered view.
    expect(screen.getByTestId('space-title')).toHaveTextContent('Answered Space');
  });
});

/**
 * Every key the application answers is answered by a Space's dispatcher
 * (ADR 0138): no command adds a listener of its own.
 */
describe('the keys a Space answers', () => {
  const pressQuestionMark = async (target: Element): Promise<void> => {
    await act(async () => {
      fireEvent.keyDown(target, { key: '?' });
      await Promise.resolve();
    });
  };

  /**
   * Two other window key listeners are not commands: Edge Authoring's, which
   * reads whether Alt is held during a connection drag, and React Flow's own
   * `useKeyPress`, whose keys (Shift+arrow's nudge, Escape's unselect) are the
   * bindings no command performs yet.
   */
  it('adds no window key listener but the dispatcher’s, authoring and presenting', async () => {
    const added = vi.spyOn(window, 'addEventListener');
    try {
      const { initial } = await openPresentable();
      await pressP();
      expect(initial.app.navigation.getState().mode).toBe('presenting');

      const keyListeners = added.mock.calls
        .filter(([type]) => type === 'keydown')
        .map(([, listener]) => (listener instanceof Function ? listener.name : 'an object'));
      expect(keyListeners).toContain('dispatchKey');
      expect(new Set(keyListeners.filter((name) => name !== 'dispatchKey'))).toEqual(
        new Set(['downHandler', 'updateModifier']),
      );
    } finally {
      added.mockRestore();
    }
  });

  it('opens the shortcut sheet with ? from the canvas, from Full View and while presenting', async () => {
    const { initial } = await openPresentable();
    const sheet = () => screen.queryByRole('dialog', { name: 'Keyboard shortcuts' });

    await pressQuestionMark(document.body);
    expect(sheet()).toBeVisible();
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('dialog', { name: 'Keyboard shortcuts' }), {
        key: 'Escape',
      });
      await Promise.resolve();
    });
    expect(sheet()).toBeNull();

    const node = focusResource();
    await act(async () => {
      fireEvent.keyDown(node, { key: ' ' });
      await Promise.resolve();
    });
    const fullView = screen.getByRole('region', { name: 'Full View' });
    await pressQuestionMark(fullView);
    expect(sheet()).toBeVisible();
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('dialog', { name: 'Keyboard shortcuts' }), {
        key: 'Escape',
      });
      await Promise.resolve();
    });
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('region', { name: 'Full View' }), { key: 'Escape' });
      await Promise.resolve();
    });

    await pressP();
    expect(initial.app.navigation.getState().mode).toBe('presenting');
    await pressQuestionMark(document.body);
    expect(sheet()).toBeVisible();
  });
});
