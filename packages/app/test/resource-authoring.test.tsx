import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  type RenderResult,
} from '@testing-library/react';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';

import {
  encodeCompactUuid,
  spaceSnapshotSchema,
  uuidSchema,
  type SpaceSnapshot,
} from '@project/core';
import { isOfKind } from '@project/plugins/testing';
import { loadSpaceSnapshot } from '@project/graph';
import {
  MemorySpaceBackend,
  MemorySpaceBackendTestControl,
  type SpaceSession,
} from '@project/persistence';
import type { HistoryApi } from '../src/browser-location';
import { recordingHistory } from './browser-history';
import { mountSpace } from './space-mounting';
import { composeApp } from '../src/compose-app';
import { openTestSpace } from './opened-space';
import {
  createResource,
  createResourceControl,
  deleteMapItem,
  deleteGraphItem,
  identityRenameItem,
  newGraphItem,
  newMapItem,
  openMapMenu,
  presentControl,
  unavailable,
} from './command-dock';
import { selectResource } from './resource-selection';
import { stubResizeObserver } from './resize-observer';
import { TEST_ASSETS, textAsset, textAt } from './markdown-texts';

const SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const OTHER_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const REFERENCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000006');
const SECOND_REFERENCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000007');
const OTHER_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-00000000000a');
const OTHER_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-00000000000b');

/** Replace CodeMirror source through its public editable surface. */
const replaceMarkdownSource = (value: string): HTMLElement => {
  const source = screen.getByRole('textbox', { name: 'Markdown source of A' });
  source.focus();
  fireEvent.keyDown(source, { key: 'a', ctrlKey: true });
  fireEvent.paste(source, { clipboardData: { getData: () => value } });
  return source;
};

/**
 * Two Resources on one Graph the Map owns, so the graph opens on a Positioned
 * canvas with a placement already installed and presenting has a traversal to
 * run.
 */
const snapshot: SpaceSnapshot = spaceSnapshotSchema.parse({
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
          [RESOURCE_ID]: { x: 10, y: 20 },
          [OTHER_RESOURCE_ID]: { x: 300, y: 20 },
        },
        graphs: [
          { id: GRAPH_ID, title: 'Graph', edges: [{ from: RESOURCE_ID, to: OTHER_RESOURCE_ID }] },
        ],
      },
    ],
    defaultMap: MAP_ID,
  },
  resources: [
    {
      id: RESOURCE_ID,
      document: { title: 'A', kind: 'markdown', content: { url: textAsset('A source') } },
    },
    {
      id: OTHER_RESOURCE_ID,
      document: { title: 'B', kind: 'markdown', content: { url: textAsset('B source') } },
    },
  ],
});

/**
 * The same content drawn three times: Resource A and two Reference Resources of it, each placed
 * and titled in its own right.
 *
 * One Reference Resource can only show that its target changed, which is the weaker half of
 * a single source of truth. Two is where an edit made through one occurrence
 * has somewhere else to be wrong — and where the editor's composite key stops
 * being redundant, since both Reference Resources resolve to the same content id.
 */
const twiceReferenced: SpaceSnapshot = spaceSnapshotSchema.parse({
  ...snapshot,
  document: {
    ...snapshot.document,
    maps: [
      {
        ...snapshot.document.maps![0],
        positions: {
          ...snapshot.document.maps![0]!.positions,
          [REFERENCE_ID]: { x: 600, y: 20 },
          [SECOND_REFERENCE_ID]: { x: 900, y: 20 },
        },
      },
    ],
  },
  resources: [
    ...snapshot.resources,
    {
      id: REFERENCE_ID,
      document: { title: 'A again', kind: 'reference', content: { target: RESOURCE_ID } },
    },
    {
      id: SECOND_REFERENCE_ID,
      document: { title: 'A once more', kind: 'reference', content: { target: RESOURCE_ID } },
    },
  ],
});

/** The default Map with two Graphs so Delete Graph is available. */
const twoGraphs: SpaceSnapshot = spaceSnapshotSchema.parse({
  ...snapshot,
  document: {
    ...snapshot.document,
    maps: [
      {
        ...snapshot.document.maps![0]!,
        graphs: [
          {
            id: GRAPH_ID,
            title: 'Graph',
            edges: [{ from: RESOURCE_ID, to: OTHER_RESOURCE_ID }],
          },
          { id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] },
        ],
      },
    ],
  },
});

/**
 * The same Space with a second Map, so a location can name a Map the
 * Space does not open on by default.
 */
const secondMap: SpaceSnapshot = spaceSnapshotSchema.parse({
  ...snapshot,
  document: {
    ...snapshot.document,
    maps: [
      ...snapshot.document.maps!,
      {
        id: OTHER_MAP_ID,
        title: 'Other Map',
        kind: 'positioned',
        positions: { [RESOURCE_ID]: { x: 0, y: 0 } },
        graphs: [{ id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] }],
      },
    ],
  },
});

const runtime = (value: SpaceSnapshot) => {
  const loaded = loadSpaceSnapshot(value);
  if (!loaded.ok) throw new Error(loaded.errors.map((error) => error.message).join('\n'));
  return loaded.space;
};

function mount(
  value: SpaceSnapshot = snapshot,
  history?: HistoryApi,
  control?: MemorySpaceBackendTestControl,
): SpaceSession {
  const stored = { snapshot: value, revision: 0n, exportedRevision: null };
  const { spaceSession: session, spaceResources } = openTestSpace(
    MemorySpaceBackend.asMeta(stored, control),
    stored,
  );
  let view: RenderResult | undefined;
  mountSpace(
    {
      id: runtime(value).id,
      session,
      app: composeApp({ spaceSession: session }),
      spaceResources,
    },
    (app) => {
      if (view === undefined) view = render(app);
      else view.rerender(app);
    },
    undefined,
    history,
  );
  return session;
}

const resourceTitleOf = (session: SpaceSession, resourceId: string): string | undefined =>
  session.getState().working.resources.find((resource) => resource.id === resourceId)?.document
    .title;

const bodyOf = (session: SpaceSession, resourceId: string): string | undefined => {
  const document = session
    .getState()
    .working.resources.find((resource) => resource.id === resourceId)?.document;
  return document !== undefined && isOfKind(document, 'markdown')
    ? textAt(document.content.url)
    : undefined;
};

/**
 * Persistence is asynchronous and the strategy that places Resources is too, so a
 * test that ends the moment it has asserted leaves both to land against an
 * unmounted tree. Waiting for the session to settle is the app's own signal that
 * everything a completed Edit started has finished.
 */
const settled = (session: SpaceSession): Promise<void> =>
  waitFor(() => expect(session.getState().persistence.kind).toBe('settled'));

beforeAll(() => {
  stubResizeObserver();
});

afterAll(() => vi.unstubAllGlobals());

describe('authoring a Resource title on the graph', () => {
  /**
   * `z.string().min(1)` counts characters, and a space is one — so the schema
   * alone accepts a title that draws as nothing, leaving a Resource that cannot be
   * told apart from its neighbours and an `Edit title of` label naming nobody.
   * Blank is the empty case wearing different bytes.
   */
  it('refuses a blank title and leaves the stored Resource alone', async () => {
    const session = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(resourceTitleOf(session, RESOURCE_ID)).toBe('A');
    await settled(session);
  });

  /** SR-68, shown as UI-50 says: the field keeps the draft and the caret. */
  it.each([
    { invalid: 'lone surrogate', draft: 'Plan \ud83d' },
    { invalid: 'NUL', draft: 'Plan\u0000draft' },
  ])(
    'keeps a title holding $invalid open with its reason, and commits nothing',
    async ({ draft }) => {
      const session = mount();
      const before = session.getState().working;
      fireEvent.click(await screen.findByRole('button', { name: 'Edit Title A' }));
      const input = screen.getByRole('textbox', { name: 'Resource title' });

      fireEvent.change(input, { target: { value: draft } });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(screen.getByRole('alert')).toHaveTextContent(
        'This title holds a character that cannot be saved. Remove it and try again.',
      );
      const held = screen.getByRole('textbox', { name: 'Resource title' });
      expect(held).toHaveValue(draft);
      expect(held).toHaveFocus();
      expect(held).toHaveAccessibleDescription(
        'This title holds a character that cannot be saved. Remove it and try again.',
      );
      expect(session.getState().working).toBe(before);
      expect(session.getState().persistence.kind).toBe('settled');
    },
  );

  /**
   * A refused title draft has nowhere to go but the editor still holding it.
   *
   * Add Map selects the empty Map it creates, so the canvas re-derives
   * with no nodes at all and the edited Resource unmounts — taking the draft text,
   * the announced reason and the caret with it, with neither of the Title's own
   * exits spent. A *valid* draft is safe without this gate, because the
   * button's own mousedown blurs the input and a valid blur completes the Title
   * (ADR 0065); a refused one is re-focused instead and the click lands anyway.
   */
  it('withdraws chrome authoring while a Resource title editor holds a refused draft', async () => {
    const session = mount();
    // **New Map is the control, and Create Resource is deliberately not.** The
    // two read different terms and the difference is the claim: `createMap`
    // requires a ready chrome name, because creating a Map *selects* it
    // and the canvas re-derives with no nodes at all — a Resource holding a live
    // draft unmounts. Creating a Resource re-derives nothing under the editor, so
    // it stays available, which is why the assertion below is on New Map
    // even though it sits behind a disclosure.
    await screen.findByTestId('selected-canvas');
    await waitFor(() => expect(unavailable(newMapItem('Map'))).toBe(false));

    // **The disclosure `newMapItem` opened is dismissed before the canvas is
    // pressed.** One open id under the whole row means a press landing while a
    // menu is open is an *outside* press, which Base UI spends on dismissing —
    // so the press below would reach the Resource only by whatever jsdom happens to
    // do with the event, and the same shape has already produced one flake in
    // the browser suite. Every helper in `command-dock.ts` opens with this line
    // for the same reason.
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');

    const newMap = newMapItem('Map');
    expect(unavailable(newMap)).toBe(true);

    // And the draft survives the attempt, which is what the gate is for.
    fireEvent.click(newMap);
    expect(session.getState().working.document.maps).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Resource title' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');
    await settled(session);
  });

  /**
   * The Map cluster's Delete reads *two* rules, and the ADR one is not the
   * one under test.
   *
   * `maps.length <= 1` is the rule the row wears on its sleeve (ADR 0079),
   * and a Space with two Maps satisfies it — so what is left to prove is the
   * other one. Every entity Edit is withdrawn while a Resource title editor holds a
   * refused draft, exactly as New Map above is, and a Delete drawn available
   * in that state is a destructive command that presses cleanly and does
   * nothing.
   */
  it('withdraws Delete Map while a Resource title editor holds a refused draft', async () => {
    const session = mount(secondMap);
    await screen.findByTestId('selected-canvas');
    await waitFor(() => expect(unavailable(deleteMapItem('Map'))).toBe(false));
    fireEvent.keyDown(document.body, { key: 'Escape' });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');

    const deleteMap = deleteMapItem('Map');
    expect(unavailable(deleteMap)).toBe(true);

    // And the Space still has both Maps, which is what an unavailable
    // destructive command is for.
    fireEvent.click(deleteMap);
    expect(session.getState().working.document.maps).toHaveLength(2);
    await settled(session);
  });

  /**
   * The Graph cluster's own lifecycle commands read the same withdrawal.
   *
   * New Graph, Delete Graph and Recolour are entity Edits exactly as New Map
   * and Delete Map are. Un-gated, the rows would press cleanly,
   * `authoring.complete` would answer `refused`, and the answer would be
   * discarded with nothing drawn anywhere. This asserts the gate; the refusal
   * the notice draws is the other half.
   */
  it('withdraws New Graph while a Resource title editor holds a refused draft', async () => {
    const session = mount();
    await screen.findByTestId('selected-canvas');
    await waitFor(() => expect(unavailable(newGraphItem('Graph'))).toBe(false));
    fireEvent.keyDown(document.body, { key: 'Escape' });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');

    const newGraph = newGraphItem('Graph');
    expect(unavailable(newGraph)).toBe(true);

    fireEvent.click(newGraph);
    expect(session.getState().working.document.maps?.[0]?.graphs).toHaveLength(1);
    await settled(session);
  });

  it('withdraws Delete Graph while a Resource title editor holds a refused draft', async () => {
    const session = mount(twoGraphs);
    await screen.findByTestId('selected-canvas');
    await waitFor(() => expect(unavailable(deleteGraphItem('Graph'))).toBe(false));
    fireEvent.keyDown(document.body, { key: 'Escape' });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');

    const deleteGraph = deleteGraphItem('Graph');
    expect(unavailable(deleteGraph)).toBe(true);

    fireEvent.click(deleteGraph);
    expect(session.getState().working.document.maps?.[0]?.graphs).toHaveLength(2);
    await settled(session);
  });

  /**
   * Escape in the Title field restores the stored Title and closes the field
   * (UI-48). The Title field answers Escape itself (`InlineTitleEditor`), apart
   * from the source editor, where Escape discards nothing (ADR 0193), so a
   * change to one leaves the other alone.
   */
  it('restores the stored Title and closes the field on Escape', async () => {
    const session = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });

    fireEvent.change(input, { target: { value: 'A draft nobody keeps' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.queryByRole('textbox', { name: 'Resource title' })).toBeNull();
    expect(resourceTitleOf(session, RESOURCE_ID)).toBe('A');
    await settled(session);
  });

  it('stores a Title normalized the way the schema normalizes it', async () => {
    const session = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });

    // Every line loses its trailing whitespace and the trailing blank line
    // goes, which is the rule a whole-string trim cannot express: it never
    // reaches the spaces after `A subtitle` (ADR 0083).
    fireEvent.change(input, { target: { value: 'Renamed A  \nA subtitle   \n' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(resourceTitleOf(session, RESOURCE_ID)).toBe('Renamed A\nA subtitle');
    await settled(session);
  });

  /**
   * A Title written on more than one line reaches the Resource whole (ADR 0083).
   *
   * The line breaks are the author's and the schema is where a Title is
   * normalized, so what this holds is that nothing between the field and the
   * stored document trims them back to one line.
   */
  it('stores a Title written on more than one line', async () => {
    const session = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });

    fireEvent.change(input, {
      target: { value: 'Auth  \nThe service, not the screen\n\nOwned by platform\n' },
    });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(resourceTitleOf(session, RESOURCE_ID)).toBe(
      'Auth\nThe service, not the screen\n\nOwned by platform',
    );
    await settled(session);
  });

  /**
   * Blank is still the empty case wearing different bytes, and a draft of
   * nothing but line breaks is the shape the capability adds. The sentence is
   * the application's for the domain's stable code (ADR 0057).
   */
  it('refuses a Title of nothing but line breaks and keeps the draft', async () => {
    const session = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Title A' }));
    const input = screen.getByRole('textbox', { name: 'Resource title' });

    fireEvent.change(input, { target: { value: '\n  \n\n' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');
    expect(input).toHaveValue('\n  \n\n');
    expect(input).toHaveFocus();
    expect(resourceTitleOf(session, RESOURCE_ID)).toBe('A');
    await settled(session);
  });
});

/**
 * The gap between `present()`'s refusal and the control that calls it, at the one
 * place it opens.
 *
 * An empty Graph is legal, and ADR 0040 makes it *ordinary*: creating a Map
 * mints its one Active Graph holding nothing, so this is the state the author is
 * in immediately after Add Map. `graphStartResource`
 * has no answer for such a Graph, so `present()` returns having changed nothing
 * — and an enabled control would read `Present` and swallow the click.
 *
 * Neither half proves this on its own: the refusal is in Navigation and the
 * enablement is `presentDisabled` in `dock-chrome.ts`, and the two must agree.
 */
describe('presenting from a Map', () => {
  it('offers Present on a Map whose Active Graph holds an Edge', async () => {
    // The other half of the same control, and the reason it is here: the test
    // above passes just as well against a Present that is disabled always, so
    // on its own it cannot tell "refuses an empty Graph" from "refuses
    // everything". `snapshot`'s Map owns one Graph with one Edge, which is
    // the smallest presentable Space.
    const session = mount(snapshot);

    await screen.findByTestId('selected-canvas');
    expect(unavailable(presentControl('Graph'))).toBe(false);
    await settled(session);
  });
});

describe('the browser location, from the surface', () => {
  /**
   * One of two mount tests left, and the whole of what a mount can add.
   *
   * Every rule about *what* a position deserves is `browser-location.test.ts`'s,
   * proved against a recording `HistoryApi` with no DOM. What only a mount can
   * show is that the Map row spends its choice on that module rather than on
   * a browser of its own — so this asserts the write reached the seam, and
   * nothing about how the seam decided.
   */
  it('spends a Map choice on the injected History API', async () => {
    const mapView = `/spaces/${encodeCompactUuid(SPACE_ID)}/maps/${encodeCompactUuid(MAP_ID)}`;
    const history = recordingHistory(mapView);
    const session = mount(secondMap, history);
    await screen.findByTestId('selected-canvas');

    openMapMenu('Map');
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Other Map' }));

    await waitFor(() =>
      expect(history.writes).toEqual([
        {
          method: 'push',
          path: `/spaces/${encodeCompactUuid(SPACE_ID)}/maps/${encodeCompactUuid(OTHER_MAP_ID)}`,
        },
      ]),
    );
    await settled(session);
  });
});

/** The Editor Pane, while an edit of `name` runs. */
const editorPaneOf = (name: string): HTMLElement =>
  screen.getByRole('region', { name: `Editing ${name}` });

/** The close control on an edit's tab: a pointer target hidden from assistive technology. */
const closeControl = (name: string): HTMLElement => screen.getByLabelText(`Close ${name}`);

/** Select Resource A, open it, then begin an edit of its Markdown in the Editor Pane. */
async function openEditor(): Promise<void> {
  await selectResource('A');
  fireEvent.click(await screen.findByRole('button', { name: 'Open Resource A' }));
  await screen.findByRole('button', { name: 'Edit Markdown source of A' });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource A' }));
  await screen.findByRole('textbox', { name: 'Markdown source of A' });
}

describe('authoring an opened Resource', () => {
  it('renames a Reference Resource through the shared Title interaction and preserves Target content', async () => {
    const referenced = spaceSnapshotSchema.parse({
      ...snapshot,
      document: {
        ...snapshot.document,
        maps: [
          {
            ...snapshot.document.maps![0],
            positions: {
              ...snapshot.document.maps![0]!.positions,
              [REFERENCE_ID]: { x: 600, y: 20 },
            },
          },
        ],
      },
      resources: [
        ...snapshot.resources,
        {
          id: REFERENCE_ID,
          document: {
            title: 'A again',
            kind: 'reference',
            content: { target: RESOURCE_ID },
          },
        },
      ],
    });
    const session = mount(referenced);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Title A again' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Resource title' }), {
      target: { value: 'Recap' },
    });
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Resource title' }), { key: 'Enter' });

    expect(session.getState().working.resources).toContainEqual(snapshot.resources[0]);
    expect(session.getState().working.resources).toContainEqual({
      ...referenced.resources[2],
      document: { ...referenced.resources[2]!.document, title: 'Recap' },
    });
    await settled(session);
  });

  /**
   * "Every place showing that content changes together" is the promise, and one
   * Reference Resource cannot test it: reading the edit back through the target only says the
   * target was written. A second Reference Resource is a second occurrence that has to have
   * moved with it, and it never touched the edit itself.
   */
  it('updates shared content only when its Target is opened explicitly', async () => {
    const session = mount(twiceReferenced);

    await openEditor();
    replaceMarkdownSource('Written once, shown everywhere');
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource A' }));

    // Save stores the text, then commits its URL (ADR 0142).
    await waitFor(() =>
      expect(bodyOf(session, RESOURCE_ID)).toBe('Written once, shown everywhere'),
    );
    expect(session.getState().working.resources).toContainEqual(twiceReferenced.resources[2]);
    expect(session.getState().working.resources).toContainEqual(twiceReferenced.resources[3]);
    await settled(session);
  });

  it('opens each Reference Resource on resolved Target content without a source editor', async () => {
    const session = mount(twiceReferenced);

    await selectResource('A again');
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource A again' }));
    expect(await screen.findByText('A source')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: /Markdown source/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Resource A again' }));

    await selectResource('A once more');
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource A once more' }));
    expect(await screen.findByText('A source')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: /Markdown source/ })).not.toBeInTheDocument();
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });

  /**
   * Presenting draws the active Resource's content *in place of* the Resource
   * (`showActiveResourceContent`), so a live editor cannot survive it and its draft
   * would go with none of ADR 0064's four exits spent. Rather than let a mode
   * change discard a document, presenting is unavailable while an edit runs and
   * the author settles it first.
   *
   * This is the one control outside the canvas that needs to know an edit is
   * running.
   */
  it('cannot start presenting over a live content edit', async () => {
    const session = mount();
    await openEditor();
    expect(screen.getByRole('button', { name: 'Save Resource A' })).toBeVisible();

    expect(unavailable(presentControl('Graph'))).toBe(true);
    fireEvent.click(presentControl('Graph'));

    expect(screen.getByRole('textbox', { name: 'Markdown source of A' })).toBeVisible();
    await settled(session);
  });

  it('presents once the author has settled the edit', async () => {
    const session = mount();
    await openEditor();
    fireEvent.click(closeControl('A'));

    fireEvent.click(presentControl('Graph'));

    expect(screen.queryByRole('button', { name: /^Open Resource/ })).not.toBeInTheDocument();
    await settled(session);
  });

  it('creates beside a source draft and Escape cancels only naming', async () => {
    const session = mount();
    await openEditor();
    const source = replaceMarkdownSource('Keep me');
    const create = createResourceControl();
    expect(unavailable(create)).toBe(false);
    fireEvent.click(create);
    const title = await screen.findByRole('textbox', { name: 'Resource title' });
    expect(title).toHaveFocus();
    fireEvent.change(title, { target: { value: 'Cancelled' } });
    fireEvent.keyDown(title, { key: 'Escape' });
    expect(session.getState().working.resources).toHaveLength(3);
    expect(session.getState().working.resources.at(-1)?.document.title).toBe('Resource 1');
    expect(source).toHaveTextContent('Keep me');
    expect(tabOf('A')).toHaveAttribute('aria-selected', 'true');
    await settled(session);
  });

  it('renames the edited Resource and saves only its source', async () => {
    const session = mount();
    await openEditor();
    replaceMarkdownSource('Keep me');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Title A' }));
    const title = await screen.findByRole('textbox', { name: 'Resource title' });
    fireEvent.change(title, { target: { value: 'New name' } });
    fireEvent.keyDown(title, { key: 'Enter' });
    await waitFor(() => expect(tabOf('New name')).toHaveAttribute('aria-selected', 'true'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource New name' }));
    await waitFor(() => expect(bodyOf(session, RESOURCE_ID)).toBe('Keep me'));
    expect(
      session.getState().working.resources.find((r) => r.id === RESOURCE_ID)?.document.title,
    ).toBe('New name');
    await settled(session);
  });

  /**
   * The Map's rename is withdrawn while a Resource title editor owns the caret;
   * its address is not.
   *
   * Renaming a Map is the very chrome title edit that condition withdraws.
   * Copying an address is not an edit at all — an address is a fact about the
   * Map rather than a change to it — so the menu stays and only Rename is
   * unavailable. The name is the disclosure, so switching stays reachable.
   */
  /** The three names the Dock draws, which the one `chromeTitleEdit` answers for. */
  const CHROME_IDENTITIES = ['space-title', 'selected-canvas', 'active-graph'] as const;

  it('withdraws all three chrome renames while a Resource title editor is open', async () => {
    const session = mount();
    await settled(session);

    // **All three, because one `chromeTitleEdit` answers for the whole bar.**
    // The Space sits behind that guard beside the Map and the Graph, and the
    // three go together. Read on the Map alone, a regression leaving the
    // Space's name live while a Resource title editor owned the caret would
    // pass — which is the one collision the guard exists to prevent.
    for (const identity of CHROME_IDENTITIES) {
      expect([identity, unavailable(identityRenameItem(identity))]).toEqual([identity, false]);
    }
    fireEvent.keyDown(document.body, { key: 'Escape' });

    createResource('Markdown Resource');
    expect(await screen.findByRole('textbox', { name: 'Resource title' })).toBeVisible();

    for (const identity of CHROME_IDENTITIES) {
      expect([identity, unavailable(identityRenameItem(identity))]).toEqual([identity, true]);
    }
    await settled(session);
  });

  it('adds a Resource again once the author has settled the edit', async () => {
    const session = mount();
    await openEditor();
    fireEvent.click(closeControl('A'));

    createResource('Markdown Resource');

    expect(session.getState().working.resources).toHaveLength(3);
    expect(await screen.findByRole('textbox', { name: 'Resource title' })).toHaveValue(
      'Resource 1',
    );
    await settled(session);
  });

  /**
   * One press completes the Edit and continues at the new Resource's Title,
   * exactly as Markdown creation does (ADR 0089, ADR 0113).
   */
  it('creates an Ur Resource in one press and continues in its Title', async () => {
    const session = mount();
    await settled(session);

    createResource('Ur Resource');

    const created = session.getState().working.resources.at(-1);
    expect(created?.document).toEqual({ title: 'Resource 1', kind: 'ur', content: {} });
    const title = await screen.findByRole('textbox', { name: 'Resource title' });
    expect(title).toHaveValue('Resource 1');
    expect(title).toHaveFocus();
    await settled(session);
  });

  /**
   * A draft is seeded once from the Resource its editor was mounted on, so an
   * event reaching another Resource's node while A is being edited must not
   * leave A's text wearing B's identity — Save would then write A's title and
   * body over B.
   *
   * The invariant has to survive an event from any node — including a
   * synthetic or stale event delivered after the editor opened — so the
   * keypress is dispatched onto B's node element directly.
   */
  it('never carries one Resource’s draft onto another', async () => {
    const session = mount();
    await openEditor();
    replaceMarkdownSource('A rewritten');

    fireEvent.keyDown(screen.getByTestId(`rf__node-${OTHER_RESOURCE_ID}`), { key: 'Enter' });

    // Whatever the editor shows, it must not be A's draft under B's id.
    expect(screen.getByRole('heading', { name: 'A' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Markdown source of A' })).toHaveTextContent(
      'A rewritten',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save Resource A' }));

    expect(resourceTitleOf(session, OTHER_RESOURCE_ID)).toBe('B');
    expect(bodyOf(session, OTHER_RESOURCE_ID)).toBe('B source');
    await settled(session);
  });

  /**
   * A click outside the editor ends nothing; the tab's close control ends the
   * edit, asking first about the changed draft.
   */
  it('closes without committing from the tab after a press outside the fields', async () => {
    const session = mount();
    await openEditor();
    replaceMarkdownSource('A rewritten');

    fireEvent.click(screen.getByTestId(`rf__node-${OTHER_RESOURCE_ID}`));
    expect(screen.getByRole('textbox', { name: 'Markdown source of A' })).toBeVisible();
    fireEvent.click(closeControl('A'));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole('textbox', { name: 'Markdown source of A' }),
      ).not.toBeInTheDocument(),
    );
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });
});

/** Begin an edit of Resource A from its rail, Open or Closed as the Map stores it. */
async function editA(): Promise<HTMLElement> {
  await selectResource('A');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource A' }));
  return screen.findByRole('textbox', { name: 'Markdown source of A' });
}

describe('editing source in the Editor Pane', () => {
  it('opens the Editor Pane on Edit of a Closed Resource, with its tab and the caret, and leaves the Resource Closed', async () => {
    const session = mount();
    const source = await editA();

    const pane = editorPaneOf('A');
    expect(pane).toContainElement(source);
    await waitFor(() => expect(source).toHaveFocus());
    const tab = within(pane).getByRole('tab', { name: 'A' });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(tab).toHaveAttribute('aria-keyshortcuts', 'Delete');
    // The Resource is drawn as the Map stores it: Closed, offering Open (ADR 0205).
    const article = screen.getByRole('article', { name: 'A' });
    expect(article).not.toContainElement(source);
    expect(screen.getByRole('button', { name: 'Open Resource A' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(within(article).queryByText('A source')).not.toBeInTheDocument();
    await settled(session);
  });

  it('begins the edit in the Editor Pane from a press on a selected Open Resource’s body', async () => {
    const session = mount();
    await selectResource('A');
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource A' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Markdown source of A' }));

    const source = await screen.findByRole('textbox', { name: 'Markdown source of A' });
    expect(editorPaneOf('A')).toContainElement(source);
    // The Open Resource still draws its stored text, not the draft.
    replaceMarkdownSource('A draft');
    expect(within(screen.getByRole('article', { name: 'A' })).getByText('A source')).toBeVisible();
    await settled(session);
  });

  it('lists the Editor Pane’s keys in the shortcut sheet only while an edit is open', async () => {
    const session = mount();
    const sheet = () => screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    const showSheet = async () => {
      await act(async () => {
        fireEvent.keyDown(document.body, { key: '?' });
        await Promise.resolve();
      });
      return sheet();
    };
    const closeSheet = async () => {
      await act(async () => {
        fireEvent.keyDown(sheet(), { key: 'Escape' });
        await Promise.resolve();
      });
    };
    await editA();
    // Save announces the key the sheet lists, from the one declaration (UI-7).
    expect(
      within(editorPaneOf('A')).getByRole('button', { name: 'Save Resource A' }),
    ).toHaveAttribute('aria-keyshortcuts', 'Meta+Enter Control+Enter');

    expect(within(await showSheet()).getByText('In the Editor Pane')).toBeVisible();
    expect(within(sheet()).getByText('Save the edit in the Editor Pane')).toBeVisible();
    await closeSheet();

    fireEvent.keyDown(within(editorPaneOf('A')).getByRole('tab', { name: 'A' }), {
      key: 'Delete',
    });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Editing A' })).not.toBeInTheDocument(),
    );
    expect(within(await showSheet()).queryByText('In the Editor Pane')).toBeNull();
    await closeSheet();
    await settled(session);
  });

  it('closes the Editor Pane and discard question when the stored Space replaces the draft', async () => {
    const backend = new MemorySpaceBackendTestControl();
    const session = mount(snapshot, undefined, backend);
    await editA();
    replaceMarkdownSource('Uncommitted local draft');
    fireEvent.click(closeControl('A'));
    expect(
      await screen.findByRole('alertdialog', { name: 'Discard your changes to A?' }),
    ).toBeVisible();
    backend.queueResult({
      kind: 'conflict',
      conflicts: [
        { spaceId: SPACE_ID, current: { snapshot, revision: 1n, exportedRevision: null } },
      ],
    });
    await act(async () => {
      session.submit({ ...snapshot, document: { ...snapshot.document, title: 'Local title' } });
      await Promise.resolve();
    });
    const conflict = await screen.findByRole('alertdialog', { name: 'Changes conflict' });
    fireEvent.click(within(conflict).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('region', { name: 'Editing A' })).not.toBeInTheDocument();
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });

  it('commits the draft with Save and closes the Editor Pane', async () => {
    const session = mount();
    await editA();
    replaceMarkdownSource('Saved from the Editor Pane');

    fireEvent.click(within(editorPaneOf('A')).getByRole('button', { name: 'Save Resource A' }));

    await waitFor(() => expect(bodyOf(session, RESOURCE_ID)).toBe('Saved from the Editor Pane'));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Editing A' })).not.toBeInTheDocument(),
    );
    await settled(session);
  });

  it('commits the draft with Mod-Enter and returns focus to the Resource', async () => {
    const session = mount();
    await editA();
    const source = replaceMarkdownSource('Saved by key');

    fireEvent.keyDown(source, { key: 'Enter', ctrlKey: true });

    await waitFor(() => expect(bodyOf(session, RESOURCE_ID)).toBe('Saved by key'));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Editing A' })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(screen.getByTestId(`rf__node-${RESOURCE_ID}`)).toHaveFocus());
    await settled(session);
  });

  it('ends an unchanged edit at once from its tab’s close control', async () => {
    const session = mount();
    await editA();

    fireEvent.click(closeControl('A'));

    expect(screen.queryByRole('region', { name: 'Editing A' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });

  it('asks before discarding a changed draft, and keeps it until that answer', async () => {
    const session = mount();
    await editA();
    replaceMarkdownSource('A changed draft');
    expect(within(editorPaneOf('A')).getByRole('img', { name: 'unsaved' })).toBeInTheDocument();

    fireEvent.click(closeControl('A'));
    const asking = await screen.findByRole('alertdialog', {
      name: 'Discard your changes to A?',
    });
    fireEvent.click(within(asking).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('textbox', { name: 'Markdown source of A' })).toHaveTextContent(
      'A changed draft',
    );

    fireEvent.click(closeControl('A'));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Editing A' })).not.toBeInTheDocument(),
    );
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });

  it('ends the edit with Delete on its focused tab and returns focus to the Resource', async () => {
    const session = mount();
    await editA();
    const tab = within(editorPaneOf('A')).getByRole('tab', { name: 'A' });
    tab.focus();

    fireEvent.keyDown(tab, { key: 'Delete' });

    expect(screen.queryByRole('region', { name: 'Editing A' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId(`rf__node-${RESOURCE_ID}`)).toHaveFocus());
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });

  it('discards nothing on Escape, and keeps the draft and Editor Pane through a press on the canvas', async () => {
    const session = mount();
    await editA();
    const source = replaceMarkdownSource('Kept draft');

    fireEvent.keyDown(source, { key: 'Escape' });
    fireEvent.click(screen.getByTestId(`rf__node-${OTHER_RESOURCE_ID}`));
    fireEvent.blur(source);

    expect(editorPaneOf('A')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Markdown source of A' })).toHaveTextContent(
      'Kept draft',
    );
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });

  it('draws the Resource at its stored size and leaves its neighbours where they are', async () => {
    const session = mount();
    const node = (id: string) => screen.getByTestId(`rf__node-${id}`);
    await selectResource('A');
    const before = [node(RESOURCE_ID).style.cssText, node(OTHER_RESOURCE_ID).style.cssText];

    await editA();
    await settled(session);

    expect([node(RESOURCE_ID).style.cssText, node(OTHER_RESOURCE_ID).style.cssText]).toEqual(
      before,
    );
    expect(screen.getByTestId('canvas-resource-actions')).toBeInTheDocument();
  });
});

/** The Editor Pane, whichever edit is selected. */
const editorPane = (): HTMLElement => screen.getByRole('region', { name: /^Editing / });

/** An edit's tab in the Editor Pane. */
const tabOf = (name: string): HTMLElement =>
  within(editorPane()).getByRole('tab', { name: new RegExp(`^${name}`, 'u') });

/** Replace the text in `name`'s source editor with `value`, as a paste over a select-all does. */
const replaceSourceOf = (name: string, value: string): HTMLElement => {
  const source = screen.getByRole('textbox', { name: `Markdown source of ${name}`, hidden: true });
  fireEvent.keyDown(source, { key: 'a', ctrlKey: true });
  fireEvent.paste(source, { clipboardData: { getData: () => value } });
  return source;
};

/** Begin an edit of B while A's edit is open, with A's draft changed. */
async function editAThenB(): Promise<HTMLElement> {
  await editA();
  replaceMarkdownSource('A draft');
  await selectResource('B');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource B' }));
  return screen.findByRole('textbox', { name: 'Markdown source of B' });
}

describe('several source edits in the Editor Pane (ADR 0193)', () => {
  it('opens a second tab, selected, with the caret, on Edit of another Resource while an edit is open', async () => {
    const session = mount();
    const source = await editAThenB();

    await waitFor(() => expect(source).toHaveFocus());
    expect(tabOf('B')).toHaveAttribute('aria-selected', 'true');
    expect(tabOf('A')).toHaveAttribute('aria-selected', 'false');
    // A is parked: its draft is kept, and its Resource drawn as the Map stores it.
    expect(
      screen.getByRole('textbox', { name: 'Markdown source of A', hidden: true }),
    ).toHaveTextContent('A draft');
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });

  it('returns to the existing source edit from another drawing of its Resource', async () => {
    const session = mount(twiceReferenced);
    await selectResource('A again');
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource A again' }));
    expect(await screen.findByText('A source')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Edit Resource A again' })).toBeNull();
    await editA();
    const source = replaceMarkdownSource('first');
    fireEvent.keyDown(source, { key: 'Home' });
    await selectResource('B');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource B' }));
    await screen.findByRole('textbox', { name: 'Markdown source of B' });
    const other = replaceSourceOf('B', 'second');

    await selectResource('A again');
    const resume = await screen.findByRole('button', { name: 'Edit Resource A again' });
    fireEvent.click(resume);
    await waitFor(() => expect(source).toHaveFocus());
    expect(within(editorPane()).getAllByRole('tab')).toHaveLength(2);
    expect(tabOf('A')).toHaveAttribute('aria-selected', 'true');
    act(() => resume.focus());
    fireEvent.click(resume);
    expect(source).toHaveFocus();
    fireEvent.paste(source, { clipboardData: { getData: () => 'before ' } });
    fireEvent.keyDown(other, { key: 'Enter', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource A' }));
    await waitFor(() => expect(bodyOf(session, RESOURCE_ID)).toBe('before first'));
    expect(bodyOf(session, OTHER_RESOURCE_ID)).toBe('B source');
    expect(other).toHaveTextContent('second');
    expect(tabOf('B')).toHaveAttribute('aria-selected', 'true');
    await settled(session);
  });

  it('gives the Claim to the chosen tab, and Saves the selected edit alone', async () => {
    const session = mount();
    await editAThenB();
    replaceSourceOf('B', 'B draft');

    fireEvent.click(tabOf('A'));

    const sourceA = screen.getByRole('textbox', { name: 'Markdown source of A' });
    await waitFor(() => expect(sourceA).toHaveFocus());
    expect(tabOf('A')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(sourceA, { key: 'Enter', ctrlKey: true });

    await waitFor(() => expect(bodyOf(session, RESOURCE_ID)).toBe('A draft'));
    expect(bodyOf(session, OTHER_RESOURCE_ID)).toBe('B source');
    // Ending the selected edit selects the one beside it, keeping its draft.
    await waitFor(() => expect(screen.queryByRole('tab', { name: /^A/u })).toBeNull());
    expect(tabOf('B')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('textbox', { name: 'Markdown source of B' })).toHaveTextContent(
      'B draft',
    );
    await settled(session);
  });

  it('asks before closing a changed parked edit, and leaves the selection where it is', async () => {
    const session = mount();
    await editAThenB();

    fireEvent.click(closeControl('A'));
    const asking = await screen.findByRole('alertdialog', { name: 'Discard your changes to A?' });
    fireEvent.click(within(asking).getByRole('button', { name: 'Discard' }));

    await waitFor(() => expect(screen.queryByRole('tab', { name: /^A/u })).toBeNull());
    expect(tabOf('B')).toHaveAttribute('aria-selected', 'true');
    expect(editorPaneOf('B')).toBeInTheDocument();
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await settled(session);
  });

  it('closes the Editor Pane once the last edit ends and returns focus to its Resource', async () => {
    const session = mount();
    await editAThenB();
    fireEvent.click(closeControl('B'));
    await waitFor(() => expect(tabOf('A')).toHaveAttribute('aria-selected', 'true'));

    fireEvent.click(closeControl('A'));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: /^Editing / })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(screen.getByTestId(`rf__node-${RESOURCE_ID}`)).toHaveFocus());
    await settled(session);
  });

  it('ends every edit and discards every draft when the stored Space replaces it', async () => {
    const backend = new MemorySpaceBackendTestControl();
    const session = mount(snapshot, undefined, backend);
    await editAThenB();
    backend.queueResult({
      kind: 'conflict',
      conflicts: [
        { spaceId: SPACE_ID, current: { snapshot, revision: 1n, exportedRevision: null } },
      ],
    });
    await act(async () => {
      session.submit({ ...snapshot, document: { ...snapshot.document, title: 'Local title' } });
      await Promise.resolve();
    });
    const conflict = await screen.findByRole('alertdialog', { name: 'Changes conflict' });
    fireEvent.click(within(conflict).getByRole('button', { name: 'Reload' }));

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: /^Editing / })).not.toBeInTheDocument(),
    );
    expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    await selectResource('A');
    expect(await screen.findByRole('button', { name: 'Edit Resource A' })).toBeEnabled();
    await settled(session);
  });

  it('keeps a refused Save visible when Edit on the same drawing refocuses the draft', async () => {
    const storage = vi
      .spyOn(TEST_ASSETS, 'store')
      .mockResolvedValueOnce({ refused: 'Cannot store this draft.' });
    try {
      const session = mount();
      await editA();
      const source = replaceMarkdownSource('Keep this draft');
      fireEvent.click(screen.getByRole('button', { name: 'Save Resource A' }));
      const pane = editorPaneOf('A');
      expect(await within(pane).findByRole('alert')).toHaveTextContent('Cannot store this draft.');
      const refocus = screen.getByRole('button', { name: 'Edit Resource A' });
      act(() => refocus.focus());
      fireEvent.click(refocus);
      await waitFor(() => expect(source).toHaveFocus());
      expect(within(pane).getByRole('alert')).toHaveTextContent('Cannot store this draft.');
      expect(source).toHaveTextContent('Keep this draft');
      expect(bodyOf(session, RESOURCE_ID)).toBe('A source');
    } finally {
      storage.mockRestore();
    }
  });

  it('offers Edit to return to the parked draft and refocuses it from its own drawing', async () => {
    const session = mount();
    await editAThenB();
    await selectResource('A');
    const resume = screen.getByRole('button', { name: 'Edit Resource A' });
    // Opening the parked Resource draws its saved text and leaves its draft parked (ADR 0205).
    fireEvent.click(screen.getByRole('button', { name: 'Open Resource A' }));
    expect(await screen.findByRole('button', { name: 'Close Resource A' })).toBeVisible();
    expect(
      await within(screen.getByRole('article', { name: 'A' })).findByText('A source'),
    ).toBeVisible();
    expect(tabOf('A')).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(resume);
    const source = await screen.findByRole('textbox', { name: 'Markdown source of A' });
    await waitFor(() => expect(source).toHaveFocus());
    expect(tabOf('A')).toHaveAttribute('aria-selected', 'true');
    expect(source).toHaveTextContent('A draft');
    const refocus = screen.getByRole('button', { name: 'Edit Resource A' });
    act(() => refocus.focus());
    expect(refocus).toHaveFocus();
    fireEvent.click(refocus);
    await waitFor(() => expect(source).toHaveFocus());
    expect(within(editorPane()).getAllByRole('tab')).toHaveLength(2);
    await settled(session);
  });
});

/*
 * Opening a Space Resource is deliberately not covered here.
 *
 * Opening is one Map-owned Edit that asks no question about the Resource's kind
 * (ADR 0064), and a Space Resource has something to draw Open, being the Map
 * it selects of the Space it references (ADR 0068). The behaviour needs a
 * *second* stored Space to be about anything, and this file's fixture is one
 * Space over a backend that holds only it, so the test lives in
 * `space-resource-selection.test.tsx` rather than being weakened to fit here.
 */
describe('the Resource affordance on the graph', () => {
  it('opens the Resource on rendered Markdown in place', async () => {
    const session = mount();

    await selectResource('A');
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource A' }));
    // The Open lands at once, and the text is read once it is drawn (ADR 0178).
    expect(await screen.findByRole('button', { name: 'Close Resource A' })).toBeVisible();
    expect(await screen.findByText('A source')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Markdown source of A' })).not.toBeInTheDocument();
    await settled(session);
  });

  /**
   * No gesture on a Resource's body opens it (ADR 0036); the Title and Opening each
   * have their own explicit control.
   */
  it('is the only pointer graph in — the Resource body opens nothing', async () => {
    const session = mount();
    const resource = (await screen.findByRole('heading', { name: 'A' })).closest(
      '.react-flow__node',
    );
    if (resource === null) throw new Error('Resource A is not drawn as a node');

    fireEvent.click(resource);
    fireEvent.doubleClick(resource);

    // The authored Open state itself, and the control an Open Resource offers:
    // the Resource the gesture lands on is the evidence.
    expect(
      session.getState().working.document.maps?.[0]?.positions[RESOURCE_ID]?.content,
    ).not.toEqual({ open: true });
    expect(screen.queryByRole('button', { name: 'Close Resource A' })).not.toBeInTheDocument();
    await settled(session);
  });
});
