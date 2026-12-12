import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { EMPTY_ASSET_REF, uuidSchema, type SpaceSnapshot } from '@project/core';
import { MemorySpaceBackend } from '@project/persistence';
import { createSourceEditorDrawerStore } from '@project/ui';
import { useResumeEditCommands } from '../src/use-resume-edit-commands';
import { createOpenSpaces } from '../src/open-spaces';
import { OpenSpacesApplication } from '../src/components/OpenSpacesApplication';
import { createResourceControl, unavailable } from './command-dock';
import { recordingHistory } from './browser-history';
import { holdExclusive, type HeldExclusive } from './held-exclusive';
import { refusingFullscreen } from './fullscreen';
import { unlinkedPresentations } from './presentations';
import { mintingIds } from './minting';
import { stubResizeObserver } from './resize-observer';

const META_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const OTHER_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const META_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const META_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const META_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const META_SPACE_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000006');
const OTHER_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000007');
const OTHER_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000008');
const OTHER_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000009');
const OTHER_IMAGE_ID = uuidSchema.parse('00000000-0000-4000-8000-00000000000a');
const UNMINTED_ID = uuidSchema.parse('00000000-0000-4000-8000-00000000000b');

const meta: SpaceSnapshot = {
  id: META_ID,
  document: {
    version: 1,
    title: 'Meta',
    defaultMap: META_MAP_ID,
    maps: [
      {
        id: META_MAP_ID,
        title: 'Map',
        kind: 'positioned',
        positions: {
          [META_RESOURCE_ID]: { x: 0, y: 0 },
          [META_SPACE_RESOURCE_ID]: { x: 0, y: 40 },
        },
        graphs: [
          {
            id: META_GRAPH_ID,
            title: 'One',
            edges: [{ from: META_RESOURCE_ID, to: META_SPACE_RESOURCE_ID }],
          },
        ],
        activeGraph: META_GRAPH_ID,
      },
    ],
  },
  resources: [
    {
      id: META_RESOURCE_ID,
      document: { title: 'Resource', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
    {
      id: META_SPACE_RESOURCE_ID,
      document: {
        title: 'Other',
        kind: 'space',
        content: { spaceId: OTHER_ID, map: OTHER_MAP_ID, graph: OTHER_GRAPH_ID },
      },
    },
  ],
};

const other: SpaceSnapshot = {
  id: OTHER_ID,
  document: {
    version: 1,
    title: 'Other',
    defaultMap: OTHER_MAP_ID,
    maps: [
      {
        id: OTHER_MAP_ID,
        title: 'Other Map',
        kind: 'positioned',
        positions: { [OTHER_RESOURCE_ID]: { x: 0, y: 0 } },
        graphs: [{ id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] }],
        activeGraph: OTHER_GRAPH_ID,
      },
    ],
  },
  resources: [
    {
      id: OTHER_RESOURCE_ID,
      document: { title: 'Resource', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
    {
      id: OTHER_IMAGE_ID,
      document: {
        title: 'Figure',
        kind: 'image',
        content: { url: 'https://example.com/figure.png' },
      },
    },
  ],
};

beforeAll(() => {
  stubResizeObserver();
});

afterAll(() => vi.unstubAllGlobals());

const openSpaces = () => {
  const backend = new MemorySpaceBackend(
    META_ID,
    [meta, other].map((snapshot) => ({ snapshot, revision: 1n, exportedRevision: null })),
  );
  return createOpenSpaces({
    fullscreen: refusingFullscreen,
    presentations: unlinkedPresentations,
    backend,
    metaSpaceId: META_ID,
    metaSpaceTitle: 'Meta',
    newId: mintingIds(UNMINTED_ID),
    history: recordingHistory(),
  });
};

it('withdraws the canvas Space’s navigation and authoring while an only-drawn Space replaces an image', async () => {
  const spaces = openSpaces();
  const initial = await spaces.open(META_ID);
  const drawing = await spaces.hold(OTHER_ID);
  render(<OpenSpacesApplication spaces={spaces} initial={initial} />);
  const openSpacesMenu = await screen.findByRole('button', { name: 'Spaces. 1 open.' });
  const heldControls = [
    screen.getByRole('button', { name: 'Map: Map' }),
    screen.getByRole('button', { name: 'Active Graph: One' }),
    screen.getByRole('button', { name: 'Present One' }),
    createResourceControl(),
  ];
  await waitFor(() => expect(unavailable(openSpacesMenu)).toBe(false));
  expect(heldControls.map(unavailable)).toEqual([false, false, false, false]);

  let held: HeldExclusive | undefined;
  act(() => {
    held = holdExclusive(spaces.pluginGate, OTHER_IMAGE_ID);
  });
  expect(held).toBeDefined();
  expect(spaces.getState().replacingImage).toBe(true);
  await waitFor(() => expect(unavailable(openSpacesMenu)).toBe(true));
  expect(heldControls.map(unavailable)).toEqual([true, true, true, true]);

  await act(async () => {
    held?.release();
    await held?.running;
  });
  await waitFor(() => expect(unavailable(openSpacesMenu)).toBe(false));
  expect(heldControls.map(unavailable)).toEqual([false, false, false, false]);
  await act(async () => {
    await drawing.release();
  });
});

it('withdraws resume commands and refuses a retained command during exclusive work in another composed Space', async () => {
  const spaces = openSpaces();
  const metaSpace = await spaces.open(META_ID);
  const otherSpace = await spaces.hold(OTHER_ID);
  const drawer = createSourceEditorDrawerStore();
  const select = vi.fn();
  drawer.publish(Symbol('source edit'), {
    name: 'Resource',
    shortTitle: 'Resource',
    resourceId: META_RESOURCE_ID,
    editor: {
      name: 'Resource',
      ariaLabel: 'Markdown source of Resource',
      value: 'draft',
      changed: true,
      saving: false,
      refusal: null,
      onValueChange: () => undefined,
    },
    selected: false,
    select,
    returnFocus: () => undefined,
  });
  const { result } = renderHook(() =>
    useResumeEditCommands(drawer, metaSpace.app.pluginGate, null),
  );
  const retained = result.current.get(META_RESOURCE_ID);
  expect(retained).toBeDefined();
  let replacement: HeldExclusive | undefined;
  act(() => {
    replacement = holdExclusive(otherSpace.entry.app.pluginGate, OTHER_IMAGE_ID);
  });
  try {
    expect(replacement).toBeDefined();
    expect(retained?.()).toBe('busy');
    expect(result.current.has(META_RESOURCE_ID)).toBe(false);
    expect(select).not.toHaveBeenCalled();
  } finally {
    await act(async () => {
      replacement?.release();
      await replacement?.running;
    });
    await otherSpace.release();
  }
  result.current.get(META_RESOURCE_ID)?.();
  expect(select).toHaveBeenCalledOnce();
});
