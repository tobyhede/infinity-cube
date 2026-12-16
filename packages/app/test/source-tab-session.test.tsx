import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_ASSET_REF,
  newUuid,
  spaceSnapshotSchema,
  uuidSchema,
  type ResourceId,
  type SpaceSnapshot,
} from '@project/core';
import { MemorySpaceBackend, MemorySpaceBackendTestControl } from '@project/persistence';
import { embeddedNodeId } from '../src/embedded-map';
import { createOpenSpaces } from '../src/open-spaces';
import { OpenSpacesApplication } from '../src/components/OpenSpacesApplication';
import { CANVAS } from '../src/space-authoring';
import { recordingHistory } from './browser-history';
import { refusingFullscreen } from './fullscreen';
import { withTestAssets } from './markdown-texts';
import { unlinkedPresentations } from './presentations';
import { stubResizeObserver } from './resize-observer';

/**
 * A source tab for a Resource of a Space drawn inside another Space's Map
 * saves through the owning Space's session as the registry holds it (ADR 0198:
 * "Removing a drawing leaves the tab and its text available. Save addresses the
 * Resource in its owning Space.").
 */

const META_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000101');
const META_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000102');
const META_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000103');

const HOME_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000110');
const HOME_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000111');
const HOME_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000112');
const SPACE_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000113');

const TARGET_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000120');
const TARGET_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000121');
const TARGET_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000122');
const INTAKE = uuidSchema.parse('00000000-0000-4000-8000-000000000123');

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
        positions: {},
        graphs: [{ id: META_GRAPH_ID, title: 'Graph 1', edges: [] }],
      },
    ],
    defaultMap: META_MAP_ID,
  },
  resources: [],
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
          [SPACE_RESOURCE_ID]: {
            x: 0,
            y: 0,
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
      id: SPACE_RESOURCE_ID,
      document: {
        title: 'Elsewhere',
        kind: 'space',
        content: { spaceId: TARGET_ID, map: TARGET_MAP_ID, graph: TARGET_GRAPH_ID },
      },
    },
  ],
});

const target: SpaceSnapshot = spaceSnapshotSchema.parse({
  id: TARGET_ID,
  document: {
    version: 1,
    title: 'Architecture',
    maps: [
      {
        id: TARGET_MAP_ID,
        title: 'Collection 1',
        kind: 'positioned',
        positions: { [INTAKE]: { x: 0, y: 0 } },
        graphs: [{ id: TARGET_GRAPH_ID, title: 'Overview', edges: [] }],
      },
    ],
    defaultMap: TARGET_MAP_ID,
  },
  resources: [
    {
      id: INTAKE,
      document: { title: 'Intake', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
  ],
});

const nodeFor = (id: string): HTMLElement => {
  const node = document.querySelector(`.react-flow__node[data-id="${id}"]`);
  if (!(node instanceof HTMLElement)) throw new Error(`no node is drawn for ${id}`);
  return node;
};

const embedded = (resourceId: ResourceId): HTMLElement =>
  nodeFor(embeddedNodeId(SPACE_RESOURCE_ID, resourceId));

/** A Resource's rail, selecting the Resource first when it is not drawn. */
const controlsOf = (node: HTMLElement): HTMLElement => {
  const railOf = () => document.querySelector(`[data-resource-rail-for="${node.dataset['id']}"]`);
  if (!(railOf() instanceof HTMLElement)) fireEvent.click(node);
  const rail = railOf();
  if (!(rail instanceof HTMLElement))
    throw new Error(`no toolbar is drawn for ${node.dataset['id']}`);
  return rail;
};

beforeAll(() => {
  stubResizeObserver();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
  HTMLElement.prototype.scrollIntoView = () => undefined;
});

afterAll(() => vi.unstubAllGlobals());

/** Home drawn with the target's Intake Open and its source tab holding a draft. */
async function openEmbeddedTab() {
  const control = new MemorySpaceBackendTestControl();
  const backend = new MemorySpaceBackend(
    META_ID,
    [meta, home, target].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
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
  await waitFor(() => expect(embedded(INTAKE)).toBeTruthy());
  fireEvent.click(
    within(controlsOf(nodeFor(SPACE_RESOURCE_ID))).getByRole('button', {
      name: /^Edit Resource/,
    }),
  );
  fireEvent.click(
    within(controlsOf(embedded(INTAKE))).getByRole('button', { name: /Open Resource/ }),
  );
  await within(controlsOf(embedded(INTAKE))).findByRole('button', { name: /Close Resource/ });
  fireEvent.click(
    await within(controlsOf(embedded(INTAKE))).findByRole('button', { name: /Edit Resource/ }),
  );
  const source = await screen.findByRole('textbox', { name: 'Markdown source of Intake' });
  fireEvent.paste(source, { clipboardData: { getData: () => 'kept draft' } });
  return { control, spaces, initial };
}

describe('a source tab whose drawing is removed', () => {
  it.each(['failed', 'conflicted'] as const)(
    'keeps the draft and reports a %s write after the drawing is removed',
    async (failure) => {
      const { control, spaces, initial } = await openEmbeddedTab();

      act(() => {
        initial.app.authoring.complete(CANVAS, {
          kind: 'changed-map-content',
          resourceId: SPACE_RESOURCE_ID,
          content: { open: false },
        });
      });
      await waitFor(() => expect(spaces.entry(TARGET_ID)).toBeUndefined());
      expect(screen.getByRole('textbox', { name: 'Markdown source of Intake' })).toHaveTextContent(
        'kept draft',
      );

      control.queueResult(
        failure === 'failed'
          ? { kind: 'retryable-failure', code: 'network' }
          : {
              kind: 'conflict',
              conflicts: [
                {
                  spaceId: TARGET_ID,
                  current: { snapshot: target, revision: 1n, exportedRevision: null },
                },
              ],
            },
      );
      fireEvent.click(screen.getByRole('button', { name: /^Save Resource/ }));

      await waitFor(() =>
        expect(spaces.entry(TARGET_ID)?.session.getState().persistence.kind).toBe(failure),
      );
      const tab = screen.getByRole('region', { name: 'Editing Intake' });
      expect(await within(tab).findByRole('alert')).toHaveTextContent(
        failure === 'failed'
          ? 'Your device could not reach the server.'
          : 'Resolve the conflict in Architecture before saving this draft.',
      );
      expect(within(tab).getByRole('textbox')).toHaveTextContent('kept draft');
      if (failure === 'failed') {
        fireEvent.click(within(tab).getByRole('button', { name: /^Save Resource/ }));
        await waitFor(() => expect(tab).not.toBeInTheDocument());
      }
    },
    20_000,
  );
});

describe('a source tab of a Space drawn inside another', () => {
  it('follows its Resource title while preserving the open draft', async () => {
    const { spaces } = await openEmbeddedTab();
    const owning = spaces.entry(TARGET_ID);
    const intake = target.resources.find(({ id }) => id === INTAKE);
    if (!owning || !intake) throw new Error('the target and Intake must exist');
    act(() => {
      owning.app.authoring.complete(CANVAS, {
        kind: 'edited-resource',
        resourceId: INTAKE,
        document: { ...intake.document, title: 'Revised' },
      });
    });
    const region = await screen.findByRole('region', { name: 'Editing Revised' });
    expect(
      within(region).getByRole('textbox', { name: 'Markdown source of Revised' }),
    ).toHaveTextContent('kept draft');
  }, 20_000);

  it('ends when its owning Space accepts a stored replacement', async () => {
    const { control, spaces } = await openEmbeddedTab();
    const owning = spaces.entry(TARGET_ID);
    if (owning === undefined) throw new Error('the target is not held');
    const remote = {
      ...target,
      resources: [],
      document: {
        ...target.document,
        maps: (target.document.maps ?? []).map((view) => ({ ...view, positions: {} })),
      },
    };
    control.queueResult({
      kind: 'conflict',
      conflicts: [
        {
          spaceId: TARGET_ID,
          current: { snapshot: remote, revision: 1n, exportedRevision: null },
        },
      ],
    });
    act(() => {
      owning.app.authoring.complete(CANVAS, {
        kind: 'deleted-resource',
        resourceId: INTAKE,
      });
    });
    await waitFor(() => expect(owning.session.getState().persistence.kind).toBe('conflicted'));
    act(() => {
      expect(owning.app.authoring.acceptStoredSpace()).toBeNull();
    });

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Markdown source of Intake' })).toBeNull(),
    );
  }, 20_000);
});

describe('exiting a Space whose Editor Drawer holds an unsaved draft', () => {
  it('warns before discarding the draft, and keeps it until the exit is confirmed', async () => {
    const { spaces } = await openEmbeddedTab();

    await expect(spaces.exit(HOME_ID)).resolves.toEqual({
      kind: 'warning',
      warnings: ['unsaved-drafts'],
    });
    expect(screen.getByRole('textbox', { name: 'Markdown source of Intake' })).toHaveTextContent(
      'kept draft',
    );

    await act(async () => {
      await expect(spaces.exit(HOME_ID, { warnings: ['unsaved-drafts'] })).resolves.toEqual({
        kind: 'exited',
      });
    });
    expect(spaces.entry(HOME_ID)).toBeUndefined();
  }, 20_000);
});

describe("the Dock's Exit Space over an unsaved draft", () => {
  it('asks before discarding the draft, keeps it on Stay, and exits on confirmation', async () => {
    const { spaces } = await openEmbeddedTab();
    const exitFromDock = async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Space: / }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Exit Space' }));
      return screen.findByRole('alertdialog', { name: 'Exit Home anyway?' });
    };

    const question = await exitFromDock();
    expect(question).toHaveTextContent(
      'Home has source tabs with changes that are not saved. Exiting discards them.',
    );
    fireEvent.click(within(question).getByRole('button', { name: 'Stay in Home' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('textbox', { name: 'Markdown source of Intake' })).toHaveTextContent(
      'kept draft',
    );
    expect(spaces.entry(HOME_ID)).toBeDefined();

    fireEvent.click(within(await exitFromDock()).getByRole('button', { name: 'Exit Home' }));
    await waitFor(() => expect(spaces.entry(HOME_ID)).toBeUndefined());
  }, 20_000);
});
