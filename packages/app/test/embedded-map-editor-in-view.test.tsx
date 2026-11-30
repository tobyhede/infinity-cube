import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_ASSET_REF,
  newUuid,
  spaceSnapshotSchema,
  uuidSchema,
  type MapPosition,
  type ResourceId,
  type SpaceSnapshot,
} from '@project/core';
import { MemorySpaceBackend } from '@project/persistence';
import { embeddedNodeId } from '../src/embedded-map';
import { createOpenSpaces } from '../src/open-spaces';
import { OpenSpacesApplication } from '../src/components/OpenSpacesApplication';
import { recordingHistory } from './browser-history';
import { mountSettled } from './settled-mount';
import { refusingFullscreen } from './fullscreen';
import { unlinkedPresentations } from './presentations';
import { stubResizeObserver } from './resize-observer';

/**
 * Keeping an editor in view inside an Open Space Resource (ADR 0178, ADR 0182),
 * through the wiring `EmbeddedMapAuthoring` holds around `embeddedEditorInView`:
 * the embedded camera pans to show an editor and returns when the edit ends,
 * and holds its identity while nothing it is made of changes, so the embedded
 * Map does not publish again on every canvas zoom frame.
 *
 * The fixture is the one `space-resource-embedded-map.test.tsx` draws: Home
 * holds an Open Space Resource drawing the target's Collection 1.
 */

const META_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const META_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const META_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const META_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');

const HOME_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000010');
const HOME_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000011');
const HOME_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000012');
const HOME_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000013');
const SPACE_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000014');

const TARGET_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000020');
const SELECTED_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000021');
const SELECTED_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000022');
const DRAWN_A = uuidSchema.parse('00000000-0000-4000-8000-000000000025');
const DRAWN_B = uuidSchema.parse('00000000-0000-4000-8000-000000000026');

/** The mark `EmbeddedMapAuthoring` leaves each time it publishes, in the benchmark build. */
const PUBLICATION = 'infinity-cube:embedded-map-publication';

/** The screen pixels a shown editor is kept clear of its visible canvas's edge (`editor-in-view.ts`). */
const VIEW_MARGIN = 48;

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
        positions: { [DRAWN_A]: { x: 0, y: 0 }, [DRAWN_B]: { x: 264, y: 0 } },
        graphs: [
          { id: SELECTED_GRAPH_ID, title: 'Overview', edges: [{ from: DRAWN_A, to: DRAWN_B }] },
        ],
      },
    ],
    defaultMap: SELECTED_MAP_ID,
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
  ],
});

const home: SpaceSnapshot = spaceSnapshotSchema.parse({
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
        positions: { [META_RESOURCE_ID]: { x: 0, y: 0 } },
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
  ],
});

async function mount(): Promise<void> {
  const backend = new MemorySpaceBackend(
    META_ID,
    [meta, home, target].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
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
  await waitFor(() => expect(queryNode(embeddedNodeId(SPACE_RESOURCE_ID, DRAWN_A))).not.toBeNull());
}

const queryNode = (id: string): HTMLElement | null => {
  const node = document.querySelector(`.react-flow__node[data-id="${id}"]`);
  return node instanceof HTMLElement ? node : null;
};

const node = (id: string): HTMLElement => {
  const found = queryNode(id);
  if (found === null) throw new Error(`no node is drawn for ${id}`);
  return found;
};

const embeddedNode = (resourceId: ResourceId): HTMLElement =>
  node(embeddedNodeId(SPACE_RESOURCE_ID, resourceId));

/** A Resource's commands, selecting it first when they are not drawn (`ResourceNode`). */
const controlsOf = (target: HTMLElement): HTMLElement => {
  const id = target.dataset['id'] ?? '';
  const drawn = (): HTMLElement | null => {
    const rail = document.querySelector(`[data-resource-rail-for="${id}"]`);
    return rail instanceof HTMLElement ? rail : null;
  };
  const before = drawn();
  if (before !== null) return before;
  fireEvent.click(target);
  const after = drawn();
  if (after === null) throw new Error(`no toolbar is drawn for ${id}`);
  return after;
};

/** Where React Flow draws a node, read from the `translate(Xpx,Ypx)` it writes on the node. */
const translation = (element: HTMLElement): MapPosition => {
  const drawn = /^translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)$/.exec(element.style.transform);
  if (drawn === null) throw new Error(`no translation is drawn: ${element.style.transform}`);
  return { x: Number(drawn[1]), y: Number(drawn[2]) };
};

/** The canvas camera, from the transform React Flow writes on its viewport. */
const canvasCamera = (): string => {
  const viewport = document.querySelector('.react-flow__viewport');
  if (!(viewport instanceof HTMLElement)) throw new Error('no canvas viewport is drawn');
  return viewport.style.transform;
};

const publications = (): number => performance.getEntriesByName(PUBLICATION).length;

beforeAll(() => {
  stubResizeObserver();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
  HTMLElement.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  vi.unstubAllEnvs();
  performance.clearMarks(PUBLICATION);
});

afterAll(() => vi.unstubAllGlobals());

describe('the camera of a Map embedded in an Open Space Resource', () => {
  it('publishes nothing again when only the canvas zoom changes', async () => {
    vi.stubEnv('MODE', 'benchmark');
    await mount();
    performance.clearMarks(PUBLICATION);
    const before = canvasCamera();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      await Promise.resolve();
    });
    // The zoom landed, with no edit running and nothing embedded changed.
    await waitFor(() => expect(canvasCamera()).not.toBe(before));
    expect(publications()).toBe(0);
  });

  it('pans to show an editor reaching past its window, and returns when the edit ends', async () => {
    await mount();
    // The authored camera draws Intake at the window's top-left edge, inside the
    // margin a shown editor keeps clear (ADR 0178).
    const authored = translation(embeddedNode(DRAWN_A));
    const canvasBefore = canvasCamera();
    fireEvent.click(
      within(controlsOf(node(SPACE_RESOURCE_ID))).getByRole('button', { name: /^Edit Resource/ }),
    );
    fireEvent.click(
      within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Open Resource/ }),
    );
    await within(controlsOf(embeddedNode(DRAWN_A))).findByRole('button', {
      name: /Close Resource/,
    });
    // Opening is not editing: the camera has not moved.
    expect(translation(embeddedNode(DRAWN_A))).toEqual(authored);
    fireEvent.click(
      await within(controlsOf(embeddedNode(DRAWN_A))).findByRole('button', {
        name: /Edit Resource/,
      }),
    );
    await waitFor(() =>
      expect(
        within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Save/ }),
      ).toHaveAttribute('aria-disabled', 'false'),
    );
    // The embedded camera pans the least distance that brings the editor's
    // top-left the margin inside the window.
    await waitFor(() =>
      expect(translation(embeddedNode(DRAWN_A))).toEqual({
        x: authored.x + VIEW_MARGIN,
        y: authored.y + VIEW_MARGIN,
      }),
    );
    // The canvas camera then keeps the editor's rect on the canvas in view.
    expect(canvasCamera()).not.toBe(canvasBefore);
    fireEvent.click(
      within(controlsOf(embeddedNode(DRAWN_A))).getByRole('button', { name: /Cancel/ }),
    );
    await waitFor(() => expect(translation(embeddedNode(DRAWN_A))).toEqual(authored));
  }, 10_000);
});
