import { describe, expect, it, vi } from 'vitest';

import {
  EMPTY_ASSET_REF,
  EDGE_TITLE_ONE_LINE,
  graphHeadShape,
  isMissingKindId,
  uuidSchema,
  type Graph,
  type JsonValue,
  type MapId,
  type SpaceSnapshot,
  type UUID,
} from '@project/core';
import { MemorySpaceBackend, openSpaceSession } from '@project/persistence';
import { GRAPH_PALETTE, nextGraphColor } from '@project/graph';
import { composeApp } from '../src/compose-app';

import {
  CANVAS,
  type AuthoringResult,
  type Settle,
  type SettledResult,
} from '../src/space-authoring';
import { createPluginGate, type PluginGate } from '../src/plugin-host/plugin-gate';
import { mintingIds } from './minting';
import { textAsset } from './markdown-texts';
import { createdEmpty, createdReference, createdImages } from './created-resources';

/**
 * The semantic operations Space Authoring offers for Resource and Graph
 * authoring, asserted through the interface that owns them.
 *
 * Every case here is a domain transition: what one completed Edit writes, what creating a Map does to it, and the
 * invariant or no-op that row names. Deliberately separate from
 * `space-authoring.test.ts`, which owns the lifecycle around a completion —
 * ordering, the install gate, persistence and replacement — rather than the
 * transitions themselves.
 */

const SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const RESOURCE_A = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const RESOURCE_B = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const RESOURCE_C = uuidSchema.parse('00000000-0000-4000-8000-000000000007');
const GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const OTHER_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000021');
const OTHER_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000022');
const MINTED = uuidSchema.parse('00000000-0000-4000-8000-000000000031');
/** The second identity an Edit mints, for the tests that create twice. */
const SECOND_MINTED = uuidSchema.parse('00000000-0000-4000-8000-000000000032');
/** A Graph identity minted by Map creation. */
const MINTED_GRAPH = uuidSchema.parse('00000000-0000-4000-8000-000000000041');
/** What a second Map creation would mint. */
const UNKNOWN_RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-000000000099');
const UNKNOWN_GRAPH = uuidSchema.parse('00000000-0000-4000-8000-000000000098');
/**
 * What a Space Resource pointed at a Space these tests never load selects (ADR 0079).
 *
 * Every Space Resource names a Map of its target and a Graph that Map owns,
 * so there is no Space Resource here with nothing chosen. Whether the pair resolves
 * is the whole aggregate's question and not this seam's: single-Space intake
 * holds one Space, so a target outside it supplies nothing to check these
 * against, which is why they can be ids and nothing more.
 */
const UNLOADED_MAP = uuidSchema.parse('00000000-0000-4000-8000-000000000097');
const UNLOADED_GRAPH = uuidSchema.parse('00000000-0000-4000-8000-000000000096');

const CENTRE = { x: 400, y: 300 };

const BLUE = GRAPH_PALETTE[0];

const MAIN_GRAPH: Graph = {
  id: GRAPH_ID,
  title: 'Main',
  edges: [{ from: RESOURCE_A, to: RESOURCE_B }],
};

/** A Space with no Maps, and so with no Graphs at all (ADR 0040). */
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
  ],
};

/** One Map placing both Resources and owning the Graph over them. */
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
        },
        graphs: [MAIN_GRAPH],
      },
    ],
    defaultMap: MAP_ID,
  },
};

const graphsOf = (snapshot: SpaceSnapshot): readonly Graph[] =>
  (snapshot.document.maps ?? []).flatMap((m) => m.graphs);

const mapOf = (snapshot: SpaceSnapshot, mapId: string) =>
  (snapshot.document.maps ?? []).find((m) => m.id === mapId);

function open(
  snapshot: SpaceSnapshot = positionedSnapshot,
  mapId: MapId = MAP_ID,
  // The ids this Edit will mint, named by the test that asserts on them rather
  // than taken from the ambient generator (ADR 0109, and `./minting`).
  newId: () => UUID = mintingIds(MINTED),
) {
  const loaded = { snapshot, revision: 0n, exportedRevision: null };
  const session = openSpaceSession(MemorySpaceBackend.asMeta(loaded), loaded);
  const { navigation, authoring, pluginGate } = composeApp({
    spaceSession: session,
    selection: mapId,
    newId,
  });
  return { session, navigation, authoring, pluginGate };
}

const openPositioned = (newId?: () => UUID) =>
  newId === undefined ? open() : open(positionedSnapshot, undefined, newId);

it('rechecks a stale mixed removal before cutting any Edges', () => {
  const { authoring, session, pluginGate } = open();
  const remove = () =>
    authoring.complete(CANVAS, {
      kind: 'removed-resource-from-map',
      resourceIds: [RESOURCE_B, RESOURCE_A],
    });
  const before = session.getState().working;
  const edit = pluginGate.claim(
    [{ resource: RESOURCE_A, mapId: MAP_ID, key: Symbol(), title: () => 'A' }],
    () => null,
    true,
  );
  pluginGate.claim([{ resource: RESOURCE_C, key: Symbol() }], () => null, true);
  const refusal = { kind: 'refused', refusal: { code: 'open-source-edit', title: 'A' } };
  expect(remove()).toEqual(refusal);
  expect(authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: RESOURCE_A })).toEqual(
    refusal,
  );
  expect(session.getState().working).toBe(before);
  edit?.release();
  expect(remove().kind).toBe('completed');
});

describe('Add Map', () => {
  it('creates and selects an empty Map with one empty Active Graph', () => {
    const { authoring, navigation, session } = open(
      positionedSnapshot,
      MAP_ID,
      mintingIds(MINTED, MINTED_GRAPH),
    );
    expect(authoring.complete(CANVAS, { kind: 'created-map' })).toEqual({ kind: 'completed' });

    expect(session.getState().working.document.maps).toEqual([
      positionedSnapshot.document.maps![0],
      {
        id: MINTED,
        title: 'Map 2',
        kind: 'positioned',
        positions: {},
        graphs: [
          {
            id: MINTED_GRAPH,
            title: 'Graph 1',
            color: GRAPH_PALETTE[0],
            headShape: 'arrow',
            edges: [],
          },
        ],
        activeGraph: MINTED_GRAPH,
      },
    ]);
    expect(session.getState().working.document.defaultMap).toBe(MINTED);
    // A new Map owns its Graph; there is no Space-level Graph collection.
    expect(Object.hasOwn(session.getState().working.document, 'graphs')).toBe(false);
    expect(navigation.getState().selectedMapId).toBe(MINTED);
  });

  it('does not require the current canvas placement to resolve', () => {
    const { authoring, navigation, session } = open(
      positionedSnapshot,
      MAP_ID,
      mintingIds(MINTED, MINTED_GRAPH),
    );

    expect(authoring.complete(CANVAS, { kind: 'created-map' })).toEqual({ kind: 'completed' });
    expect(session.getState().working.document.maps).toHaveLength(2);
    expect(navigation.getState().selectedMapId).toBe(MINTED);
  });
});

describe('Add Resource', () => {
  it('creates one neutrally titled detached Resource at the anchor it was given', () => {
    const { authoring, session } = openPositioned();

    expect(authoring.complete(CANVAS, createdEmpty('markdown', CENTRE))).toEqual({
      kind: 'completed',
      createdResourceId: MINTED,
    });

    expect(session.getState().working.resources[2]).toEqual({
      id: MINTED,
      document: { title: 'Resource 1', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    });
    expect(mapOf(session.getState().working, MAP_ID)?.positions).toEqual({
      [RESOURCE_A]: { x: 10, y: 20 },
      [RESOURCE_B]: { x: 300, y: 40 },
      [MINTED]: CENTRE,
    });
    // No Edge, and no second Graph: Add Resource adds neither (ADR 0040).
    expect(graphsOf(session.getState().working)).toEqual([MAIN_GRAPH]);
  });

  it('steps off an anchor another Resource already occupies rather than stacking exactly', () => {
    // Two creations, so two ids: a constant would answer both identically and
    // hide a duplicate, and naming them is what makes the second creation a
    // real one.
    const { authoring, session } = openPositioned(mintingIds(MINTED, SECOND_MINTED));

    authoring.complete(CANVAS, createdEmpty('markdown', CENTRE));
    authoring.complete(CANVAS, createdEmpty('markdown', CENTRE));

    const positions = mapOf(session.getState().working, MAP_ID)?.positions ?? {};
    const stacked = Object.values(positions).filter(
      (at) => at !== undefined && at.x >= CENTRE.x && at.y >= CENTRE.y,
    );
    // A visible stack, not collision avoidance: the first Resource never moves, and
    // the second takes one small diagonal step off it.
    expect(stacked).toEqual([CENTRE, { x: CENTRE.x + 24, y: CENTRE.y + 24 }]);
  });

  it('stores the canvas anchor as authored, whatever else is Open', () => {
    const openedSnapshot: SpaceSnapshot = {
      ...positionedSnapshot,
      document: {
        ...positionedSnapshot.document,
        maps: [
          {
            ...positionedSnapshot.document.maps![0]!,
            positions: {
              [RESOURCE_A]: {
                x: 10,
                y: 20,
                content: { open: true },
                size: { width: 560, height: 420 },
              },
              [RESOURCE_B]: { x: 300, y: 40 },
            },
          },
        ],
      },
    };
    const { authoring, session } = open(openedSnapshot);

    authoring.complete(CANVAS, createdEmpty('markdown', { x: 500, y: 400 }));

    // A canvas coordinate is an authored one: A being Open moved its neighbours
    // when the Edit that opened it ran, and nothing converts a drop point on the
    // way in (ADR 0084). The Resource lands where it was dropped.
    expect(mapOf(session.getState().working, MAP_ID)?.positions[MINTED]).toEqual({
      x: 500,
      y: 400,
    });
  });
});

describe('Create Mermaid Resource', () => {
  it('places a new Mermaid Resource Open, storing `{ open: true }` (ADR 0191)', () => {
    const { authoring, session } = openPositioned();

    expect(authoring.complete(CANVAS, createdEmpty('mermaid', CENTRE))).toEqual({
      kind: 'completed',
      createdResourceId: MINTED,
    });

    expect(session.getState().working.resources[2]).toEqual({
      id: MINTED,
      document: { title: 'Resource 1', kind: 'mermaid', content: { url: EMPTY_ASSET_REF } },
    });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[MINTED]).toEqual({
      ...CENTRE,
      content: { open: true },
    });
  });

  it('leaves a Markdown Resource Closed where it is created, storing no Map content (ADR 0178)', () => {
    const { authoring, session } = openPositioned();

    authoring.complete(CANVAS, createdEmpty('markdown', CENTRE));

    expect(mapOf(session.getState().working, MAP_ID)?.positions[MINTED]).toEqual(CENTRE);
  });
});

describe('Create Ur Resource', () => {
  it('creates one neutrally titled Ur Resource at the anchor, in one Edit', () => {
    const { authoring, session } = openPositioned();
    const edits: number[] = [];
    session.subscribe(() => edits.push(session.getState().working.resources.length));

    expect(authoring.complete(CANVAS, createdEmpty('ur', CENTRE))).toEqual({
      kind: 'completed',
      createdResourceId: MINTED,
    });

    // A Title and nothing else: the kind carries no content (ADR 0113).
    expect(session.getState().working.resources[2]).toEqual({
      id: MINTED,
      document: { title: 'Resource 1', kind: 'ur', content: {} },
    });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[MINTED]).toEqual(CENTRE);
    expect(graphsOf(session.getState().working)).toEqual([MAIN_GRAPH]);
    expect(new Set(edits)).toEqual(new Set([3]));
  });

  it('survives a commit and a reload through intake', async () => {
    const loaded = { snapshot: positionedSnapshot, revision: 3n, exportedRevision: null };
    const backend = MemorySpaceBackend.asMeta(loaded);
    const session = openSpaceSession(backend, loaded);
    const { authoring } = composeApp({
      spaceSession: session,
      selection: MAP_ID,
      newId: mintingIds(MINTED),
    });

    authoring.complete(CANVAS, createdEmpty('ur', CENTRE));
    await vi.waitFor(() => expect(session.getState().persistence.kind).toBe('settled'));

    const stored = await backend.loadSpace(SPACE_ID);
    const reopened = composeApp({
      spaceSession: openSpaceSession(backend, stored!),
      selection: MAP_ID,
      newId: mintingIds(MINTED),
    });
    expect(reopened.currentSpace().lookup.resource(MINTED)).toMatchObject({
      kind: 'ur',
      content: {},
      title: 'Resource 1',
    });
  });
});

describe('Create Image Resources', () => {
  const STORED = '/assets/LXEWQrcmsEQBYnyp-6wy9chTD7GQPMTbAiWHF5IaSIE';
  const THIRD_MINTED = uuidSchema.parse('00000000-0000-4000-8000-000000000033');

  it('creates one Image Resource titled Resource N, recording its URL and natural size', () => {
    const { authoring, session } = openPositioned();

    expect(
      authoring.complete(
        CANVAS,
        createdImages(
          [{ url: STORED, naturalSize: { width: 640, height: 480 } }],
          CENTRE,
          'avoidingOverlap',
        ),
      ),
    ).toEqual({ kind: 'completed', createdResourceId: MINTED });

    expect(session.getState().working.resources[2]).toEqual({
      id: MINTED,
      document: {
        title: 'Resource 1',
        kind: 'image',
        content: { url: STORED, naturalSize: { width: 640, height: 480 } },
      },
    });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[MINTED]).toEqual(CENTRE);
  });

  it('records no natural size for an image that did not load', () => {
    const { authoring, session } = openPositioned();

    authoring.complete(
      CANVAS,
      createdImages([{ url: 'https://example.com/a.png' }], CENTRE, 'exact'),
    );

    expect(session.getState().working.resources[2]?.document).toEqual({
      title: 'Resource 1',
      kind: 'image',
      content: { url: 'https://example.com/a.png' },
    });
  });

  it('creates several in one Edit, numbered in order, in a row from the anchor', () => {
    const { authoring, session } = openPositioned(mintingIds(MINTED, SECOND_MINTED, THIRD_MINTED));
    const commits: number[] = [];
    session.subscribe(() => commits.push(session.getState().working.resources.length));

    expect(
      authoring.complete(
        CANVAS,
        createdImages(
          [
            { url: 'https://example.com/1.png' },
            { url: 'https://example.com/2.png' },
            { url: 'https://example.com/3.png' },
          ],
          { x: 100, y: 200 },
          'exact',
        ),
      ),
    ).toEqual({ kind: 'completed', createdResourceId: MINTED });

    const { resources } = session.getState().working;
    expect(resources.slice(2).map(({ id, document }) => [id, document.title])).toEqual([
      [MINTED, 'Resource 1'],
      [SECOND_MINTED, 'Resource 2'],
      [THIRD_MINTED, 'Resource 3'],
    ]);
    const positions = mapOf(session.getState().working, MAP_ID)?.positions ?? {};
    // Side by side, one collapsed width and a gap apart, all on the anchor's row.
    expect([MINTED, SECOND_MINTED, THIRD_MINTED].map((id) => positions[id])).toEqual([
      { x: 100, y: 200 },
      { x: 400, y: 200 },
      { x: 700, y: 200 },
    ]);
    // One Edit: the working Space moved once, from two Resources to five.
    expect(new Set(commits.filter((count) => count !== 2))).toEqual(new Set([5]));
  });

  it('refuses a URL an Image Resource may not hold rather than throwing on intake', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(
        CANVAS,
        createdImages([{ url: 'data:image/png;base64,AAAA' }], CENTRE, 'exact'),
      ),
    ).toEqual({ kind: 'refused', refusal: { code: 'resource-content-invalid' } });
    expect(session.getState().working).toBe(before);
  });

  it('refuses a created Resource naming a Space, which only the coordinated lifecycle makes', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'created-resources',
        items: [{ kind: 'space', content: { spaceId: SPACE_ID, map: MAP_ID, graph: MAP_ID } }],
        anchor: CENTRE,
        placement: 'exact',
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'space-reference-creation-unsupported' } });
    expect(session.getState().working).toBe(before);
  });

  it('answers unchanged when asked for no Resources', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(authoring.complete(CANVAS, createdImages([], CENTRE, 'exact'))).toEqual({
      kind: 'unchanged',
    });
    expect(session.getState().working).toBe(before);
  });
});

describe('Edit Resource', () => {
  /**
   * A blank title is refused *at the interface*, not only at the field that
   * typed it. Intake rejects an empty title, and this derivation reports an
   * unloadable Space by throwing — so without this the author's own mistake
   * arrives as an exception, which the transient-authoring contract forbids.
   */
  it('refuses an empty Resource title rather than throwing on intake', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'edited-resource',
        resourceId: RESOURCE_A,
        document: { title: '', kind: 'markdown', content: { url: textAsset('A') } },
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'resource-title-required' } });
    expect(session.getState().working).toBe(before);
  });

  it('refuses a title that is only whitespace, which the schema would accept', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    // `z.string().min(1)` counts characters and a space is one, so this would
    // be stored and draw as a Resource with no name at all.
    expect(
      authoring.complete(CANVAS, {
        kind: 'edited-resource',
        resourceId: RESOURCE_A,
        document: { title: '   ', kind: 'markdown', content: { url: textAsset('A') } },
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'resource-title-required' } });
    expect(session.getState().working).toBe(before);
  });

  it('normalizes a Title as the schema does, and reads one that only gained padding as unchanged', () => {
    const { authoring, session } = openPositioned();

    // The interior line's trailing whitespace is the case that tells the two
    // rules apart: a whole-string trim leaves it, and the schema does not, so
    // the write path taking the trim would store a Title intake would not mint.
    expect(
      authoring.complete(CANVAS, {
        kind: 'edited-resource',
        resourceId: RESOURCE_A,
        document: {
          title: 'Renamed  \nA subtitle   ',
          kind: 'markdown',
          content: { url: textAsset('A') },
        },
      }),
    ).toEqual({ kind: 'completed' });
    expect(session.getState().working.resources[0]?.document.title).toBe('Renamed\nA subtitle');

    // "Renaming a Title to the same Title plus a trailing newline is therefore
    // unchanged rather than an Edit" (ADR 0083).
    expect(
      authoring.complete(CANVAS, {
        kind: 'edited-resource',
        resourceId: RESOURCE_A,
        document: {
          title: 'Renamed\nA subtitle\n',
          kind: 'markdown',
          content: { url: textAsset('A') },
        },
      }),
    ).toEqual({ kind: 'unchanged' });
  });
});

describe('Resource size and Open', () => {
  /** `positionedSnapshot` with Resource A a Space Resource. */
  const spaceSnapshot = {
    ...positionedSnapshot,
    resources: positionedSnapshot.resources.map((resource) =>
      resource.id === RESOURCE_A
        ? {
            id: RESOURCE_A,
            document: {
              title: 'A',
              kind: 'space' as const,
              content: {
                spaceId: uuidSchema.parse('00000000-0000-4000-8000-000000000095'),
                map: UNLOADED_MAP,
                graph: UNLOADED_GRAPH,
              },
            },
          }
        : resource,
    ),
  };
  /** Open or Close Resource A as its plugin does, through its Map content (ADR 0142). */
  const setOpen = (authoring: ReturnType<typeof open>['authoring'], next: boolean) =>
    authoring.complete(CANVAS, {
      kind: 'changed-map-content',
      resourceId: RESOURCE_A,
      content: { open: next },
    });

  it.each([
    ['Markdown', positionedSnapshot],
    [
      'Reference',
      {
        ...positionedSnapshot,
        resources: positionedSnapshot.resources.map((resource) =>
          resource.id === RESOURCE_A
            ? {
                id: RESOURCE_A,
                document: {
                  title: 'A',
                  kind: 'reference' as const,
                  content: { target: RESOURCE_B },
                },
              }
            : resource,
        ),
      },
    ],
    ['Space', spaceSnapshot],
  ])('Opens a %s Resource through the Map content its plugin keeps', (_kind, snapshot) => {
    const { authoring, session } = open(snapshot);

    expect(setOpen(authoring, true)).toEqual({ kind: 'completed' });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]).toEqual({
      x: 10,
      y: 20,
      content: { open: true },
    });
  });

  it('Opens and Closes a Space Resource changing nothing but its Map content', () => {
    const { authoring, session } = open(spaceSnapshot);
    const positionsBefore = mapOf(session.getState().working, MAP_ID)?.positions;

    expect(setOpen(authoring, true)).toEqual({ kind: 'completed' });
    expect(mapOf(session.getState().working, MAP_ID)?.positions).toEqual({
      ...positionsBefore,
      [RESOURCE_A]: { x: 10, y: 20, content: { open: true } },
    });
    expect(setOpen(authoring, false)).toEqual({ kind: 'completed' });
    expect(mapOf(session.getState().working, MAP_ID)?.positions).toEqual({
      ...positionsBefore,
      [RESOURCE_A]: { x: 10, y: 20, content: { open: false } },
    });
  });

  it('resizes a Closed Resource, which stays Closed, and Opening it keeps the size', () => {
    const { authoring, session } = open(spaceSnapshot);

    expect(
      authoring.complete(CANVAS, {
        kind: 'resized-resource',
        resourceId: RESOURCE_A,
        size: { width: 640, height: 480 },
      }),
    ).toEqual({ kind: 'completed' });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]).toEqual({
      x: 10,
      y: 20,
      size: { width: 640, height: 480 },
    });

    setOpen(authoring, true);
    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]).toEqual({
      x: 10,
      y: 20,
      content: { open: true },
      size: { width: 640, height: 480 },
    });
  });

  it('stays Open when resized back to the Closed Size', () => {
    const { authoring, session } = open(spaceSnapshot);
    setOpen(authoring, true);
    authoring.complete(CANVAS, {
      kind: 'resized-resource',
      resourceId: RESOURCE_A,
      size: { width: 640, height: 480 },
    });

    expect(
      authoring.complete(CANVAS, {
        kind: 'resized-resource',
        resourceId: RESOURCE_A,
        size: { width: 260, height: 146 },
      }),
    ).toEqual({ kind: 'completed' });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]).toEqual({
      x: 10,
      y: 20,
      content: { open: true },
      size: { width: 260, height: 146 },
    });
  });

  it('refuses Open as an Ur Resource’s Map content, which its plugin does not take', () => {
    const { authoring, session } = open({
      ...positionedSnapshot,
      resources: positionedSnapshot.resources.map((resource) =>
        resource.id === RESOURCE_A
          ? { id: RESOURCE_A, document: { title: 'A', kind: 'ur', content: {} } }
          : resource,
      ),
    });
    const before = session.getState().working;

    expect(setOpen(authoring, true)).toEqual({
      kind: 'refused',
      refusal: { code: 'map-content-invalid' },
    });
    expect(session.getState().working).toBe(before);
  });

  it('refuses a subject the Map does not hold and moves nobody', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: UNKNOWN_RESOURCE,
        content: { open: true },
      }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'resource-not-in-map' },
    });
    expect(session.getState().working).toBe(before);
  });

  it('is unchanged and moves nobody when the proposal is the size the Resource already has', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'resized-resource',
        resourceId: RESOURCE_A,
        size: { width: 260, height: 146 },
      }),
    ).toEqual({ kind: 'unchanged' });
    expect(session.getState().working).toBe(before);
  });
});

/** An entry storing an editSize loads and edits, and Edits keep it (ADR 0192). */
describe('A stored Edit size', () => {
  const editSize = { width: 640, height: 360 };
  const stored: SpaceSnapshot = {
    ...positionedSnapshot,
    document: {
      ...positionedSnapshot.document,
      maps: (positionedSnapshot.document.maps ?? []).map((m) =>
        m.id === MAP_ID
          ? { ...m, positions: { ...m.positions, [RESOURCE_A]: { x: 10, y: 20, editSize } } }
          : m,
      ),
    },
  };

  it('stays on its entry through a Resize, a move and a Map content Edit, which write none elsewhere', () => {
    const { authoring, session } = open(stored);
    const complete = (completion: Parameters<typeof authoring.complete>[1]) =>
      expect(authoring.complete(CANVAS, completion)).toEqual({ kind: 'completed' });
    complete({
      kind: 'resized-resource',
      resourceId: RESOURCE_A,
      size: { width: 300, height: 200 },
    });
    complete({
      kind: 'settled-resource-movement',
      moved: new Map([[RESOURCE_A, { x: 30, y: 40 }]]),
    });
    complete({ kind: 'changed-map-content', resourceId: RESOURCE_A, content: { open: true } });

    const positions = mapOf(session.getState().working, MAP_ID)?.positions;
    expect(positions?.[RESOURCE_A]).toEqual({
      x: 30,
      y: 40,
      size: { width: 300, height: 200 },
      editSize,
      content: { open: true },
    });
    for (const [id, at] of Object.entries(positions ?? {}))
      if (id !== RESOURCE_A) expect(at).not.toHaveProperty('editSize');
  });
});

describe('Exclusive work withdraws every Edit (ADR 0142)', () => {
  /** A Space composed over the shared gate, as Open Spaces composes each one. */
  const openOn = (pluginGate: PluginGate) => {
    const loaded = { snapshot: positionedSnapshot, revision: 0n, exportedRevision: null };
    const session = openSpaceSession(MemorySpaceBackend.asMeta(loaded), loaded);
    return composeApp({
      spaceSession: session,
      selection: MAP_ID,
      newId: mintingIds(MINTED),
      pluginGate,
    });
  };
  const rename = (title: string) => ({ kind: 'renamed-map' as const, mapId: MAP_ID, title });

  it('refuses every Edit in every composed Space while exclusive work runs, and admits the work’s own', async () => {
    const pluginGate = createPluginGate();
    const one = openOn(pluginGate);
    const other = openOn(pluginGate);
    let finish: () => void = () => undefined;
    const work = pluginGate
      .claim([{ resource: 'resource', key: Symbol('drawing') }], () => null)
      ?.exclusively(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );

    expect(one.authoring.complete(CANVAS, rename('Renamed'))).toEqual({
      kind: 'refused',
      refusal: { code: 'exclusive-work-running' },
    });
    expect(other.authoring.complete(CANVAS, rename('Renamed'))).toEqual({
      kind: 'refused',
      refusal: { code: 'exclusive-work-running' },
    });
    const ownResult = pluginGate.admit(() => one.authoring.complete(CANVAS, rename('By the work')));
    expect(ownResult).toEqual({ kind: 'completed' });

    finish();
    await work;
    expect(other.authoring.complete(CANVAS, rename('After'))).toEqual({ kind: 'completed' });
  });
});

describe('Exclusive work begun while Edits are queued (ADR 0142)', () => {
  it('refuses a queued Edit that is not the work’s own when it drains, and drains the work’s own', async () => {
    const pluginGate = createPluginGate();
    const loaded = { snapshot: positionedSnapshot, revision: 0n, exportedRevision: null };
    const session = openSpaceSession(MemorySpaceBackend.asMeta(loaded), loaded);
    const { authoring } = composeApp({
      spaceSession: session,
      selection: MAP_ID,
      newId: mintingIds(MINTED),
      pluginGate,
    });
    const rename = (title: string) => ({ kind: 'renamed-map' as const, mapId: MAP_ID, title });
    const settled = new Map<string, SettledResult>();
    let finish: () => void = () => undefined;
    let work: Promise<unknown> | undefined;
    // An observer of the first Edit's publication queues a plain Edit, then
    // begins exclusive work, then queues that work's own Edit.
    const stop = session.subscribe(() => {
      if (work !== undefined) return;
      authoring.complete(CANVAS, rename('Plain'), (result) => {
        settled.set('plain', result);
      });
      work = pluginGate
        .claim([{ resource: 'resource', key: Symbol('drawing') }], () => null)
        ?.exclusively(
          () =>
            new Promise<void>((resolve) => {
              finish = resolve;
            }),
        );
      pluginGate.admit(() =>
        authoring.complete(CANVAS, rename('By the work'), (result) => {
          settled.set('own', result);
        }),
      );
    });

    expect(authoring.complete(CANVAS, rename('First'))).toEqual({ kind: 'completed' });
    stop();
    expect(Object.fromEntries(settled)).toEqual({
      plain: { kind: 'refused', refusal: { code: 'exclusive-work-running' } },
      own: { kind: 'completed' },
    });
    expect(mapOf(session.getState().working, MAP_ID)?.title).toBe('By the work');
    finish();
    await work;
  });
});

describe('Change Resource border', () => {
  it('writes the full border to one Map entry, including a shown border at zero opacity', () => {
    const otherMap = {
      id: OTHER_MAP_ID,
      kind: 'positioned',
      title: 'Map 2',
      positions: { [RESOURCE_A]: { x: 20, y: 30 } },
      graphs: [{ id: OTHER_GRAPH_ID, title: 'Other', edges: [] }],
    } satisfies NonNullable<SpaceSnapshot['document']['maps']>[number];
    const original = {
      ...positionedSnapshot,
      document: {
        ...positionedSnapshot.document,
        maps: [...(positionedSnapshot.document.maps ?? []), otherMap],
      },
    };
    const { authoring, session } = open(original);
    const completion = {
      kind: 'changed-resource-border',
      resourceId: RESOURCE_A,
      border: { shown: true, width: 'thick', style: 'dashed', opacity: 0 },
    } as const;

    expect(authoring.complete(CANVAS, completion)).toEqual({ kind: 'completed' });
    const working = session.getState().working;
    expect(mapOf(working, MAP_ID)?.positions).toEqual({
      [RESOURCE_A]: { x: 10, y: 20, border: completion.border },
      [RESOURCE_B]: { x: 300, y: 40 },
    });
    expect(mapOf(working, OTHER_MAP_ID)).toEqual(otherMap);
    expect(authoring.complete(CANVAS, completion)).toEqual({ kind: 'unchanged' });
  });
});

describe('Change Map content (ADR 0142)', () => {
  /** `positionedSnapshot` with Resource A as `document`, every other entry as it was. */
  const withA = (document: SpaceSnapshot['resources'][number]['document']): SpaceSnapshot => ({
    ...positionedSnapshot,
    resources: positionedSnapshot.resources.map((resource) =>
      resource.id === RESOURCE_A ? { id: RESOURCE_A, document } : resource,
    ),
  });
  /** Only a kind a plugin draws keeps Map content, so A is an Ur Resource here. */
  const urSnapshot = withA({ title: 'A', kind: 'ur', content: {} });
  it('draws one Resource in another Shape on this Map, as one Edit that moves nothing else', () => {
    const { authoring, session } = open(urSnapshot);
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { shape: 'diamond' },
      }),
    ).toEqual({ kind: 'completed' });

    const after = session.getState().working;
    expect(mapOf(after, MAP_ID)?.positions).toEqual({
      [RESOURCE_A]: { x: 10, y: 20, content: { shape: 'diamond' } },
      [RESOURCE_B]: { x: 300, y: 40 },
    });
    expect(after.resources).toEqual(before.resources);
    expect(graphsOf(after)).toEqual(graphsOf(before));
  });

  it('is unchanged for the Shape the Resource already has', () => {
    const { authoring, session } = open(urSnapshot);
    authoring.complete(CANVAS, {
      kind: 'changed-map-content',
      resourceId: RESOURCE_A,
      content: { shape: 'diamond' },
    });
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { shape: 'diamond' },
      }),
    ).toEqual({ kind: 'unchanged' });
    expect(session.getState().working).toBe(before);
  });

  it("is unchanged for the plugin's default on an entry that stores none", () => {
    const { authoring, session } = open(urSnapshot);
    const before = session.getState().working;
    expect(mapOf(before, MAP_ID)?.positions[RESOURCE_A]).not.toHaveProperty('content');

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { shape: 'rectangle' },
      }),
    ).toEqual({ kind: 'unchanged' });
    expect(session.getState().working).toBe(before);
  });

  it('is undone by choosing the Shape it had, which the entry then stores', () => {
    const { authoring, session } = open(urSnapshot);

    authoring.complete(CANVAS, {
      kind: 'changed-map-content',
      resourceId: RESOURCE_A,
      content: { shape: 'ellipse' },
    });
    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { shape: 'rectangle' },
      }),
    ).toEqual({ kind: 'completed' });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]).toEqual({
      x: 10,
      y: 20,
      content: { shape: 'rectangle' },
    });
  });

  it('is kept through Resize, and the size through a Shape', () => {
    const { authoring, session } = open(urSnapshot);
    authoring.complete(CANVAS, {
      kind: 'resized-resource',
      resourceId: RESOURCE_A,
      size: { width: 640, height: 480 },
    });

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { shape: 'pill' },
      }),
    ).toEqual({ kind: 'completed' });
    authoring.complete(CANVAS, {
      kind: 'resized-resource',
      resourceId: RESOURCE_A,
      size: { width: 700, height: 500 },
    });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]).toEqual({
      x: 10,
      y: 20,
      size: { width: 700, height: 500 },
      content: { shape: 'pill' },
    });
  });

  it('keeps the Shape through a settled drag', () => {
    const { authoring, session } = open(urSnapshot);
    authoring.complete(CANVAS, {
      kind: 'changed-map-content',
      resourceId: RESOURCE_A,
      content: { shape: 'ellipse' },
    });

    authoring.complete(CANVAS, {
      kind: 'settled-resource-movement',
      moved: new Map([[RESOURCE_A, { x: 90, y: 120 }]]),
    });

    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]).toEqual({
      x: 90,
      y: 120,
      content: { shape: 'ellipse' },
    });
  });

  it('forgets the Shape with the rest of the entry, so Add to Map stores none again', () => {
    const { authoring, session } = open(urSnapshot);
    authoring.complete(CANVAS, {
      kind: 'changed-map-content',
      resourceId: RESOURCE_A,
      content: { shape: 'diamond' },
    });
    authoring.complete(CANVAS, { kind: 'removed-resource-from-map', resourceIds: [RESOURCE_A] });

    authoring.complete(CANVAS, {
      kind: 'added-resource-to-map',
      resourceId: RESOURCE_A,
      anchor: { x: 10, y: 20 },
    });

    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]).toEqual({
      x: 10,
      y: 20,
    });
  });

  it('refuses a Resource the Map does not hold, changing nothing', () => {
    const { authoring, session } = open(urSnapshot);
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: UNKNOWN_RESOURCE,
        content: { shape: 'diamond' },
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'resource-not-in-map' } });
    expect(session.getState().working).toBe(before);
  });

  it('changes the Shape on the one Map it names, and no other', () => {
    const twoMaps: SpaceSnapshot = {
      ...urSnapshot,
      document: {
        ...urSnapshot.document,
        maps: [
          ...(urSnapshot.document.maps ?? []),
          {
            id: OTHER_MAP_ID,
            title: 'Map 2',
            kind: 'positioned',
            positions: { [RESOURCE_A]: { x: 0, y: 0 } },
            graphs: [{ id: OTHER_GRAPH_ID, title: 'Other', edges: [] }],
          },
        ],
      },
    };
    const { authoring, session } = open(twoMaps);

    authoring.complete(CANVAS, {
      kind: 'changed-map-content',
      resourceId: RESOURCE_A,
      content: { shape: 'diamond' },
    });

    const after = session.getState().working;
    expect(mapOf(after, MAP_ID)?.positions[RESOURCE_A]?.content).toEqual({ shape: 'diamond' });
    expect(mapOf(after, OTHER_MAP_ID)).toEqual(mapOf(twoMaps, OTHER_MAP_ID));
  });

  /** A plugin's content commit is one ordinary Edit of its Resource's content (ADR 0142). */
  describe('changed content', () => {
    const OLD_URL = 'https://example.com/old.png';
    const NEW_URL = '/assets/47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU';
    const imageSnapshot = withA({ title: 'Figure', kind: 'image', content: { url: OLD_URL } });

    it('replaces the content, keeping the Resource’s identity, Title, placement and Edges', () => {
      const { authoring, session } = open(imageSnapshot);
      const before = session.getState().working;
      expect(
        authoring.complete(CANVAS, {
          kind: 'changed-content',
          resourceId: RESOURCE_A,
          content: { url: NEW_URL, naturalSize: { width: 4, height: 3 } },
        }),
      ).toEqual({ kind: 'completed' });
      const after = session.getState().working;
      expect(after.resources.find(({ id }) => id === RESOURCE_A)?.document).toEqual({
        title: 'Figure',
        kind: 'image',
        content: { url: NEW_URL, naturalSize: { width: 4, height: 3 } },
      });
      expect(after.resources.map(({ id }) => id)).toEqual(before.resources.map(({ id }) => id));
      expect(after.document.maps?.map(({ positions, graphs }) => ({ positions, graphs }))).toEqual(
        before.document.maps?.map(({ positions, graphs }) => ({ positions, graphs })),
      );
    });

    it('answers unchanged for the content the Resource already holds', () => {
      const { authoring } = open(imageSnapshot);
      expect(
        authoring.complete(CANVAS, {
          kind: 'changed-content',
          resourceId: RESOURCE_A,
          content: { url: OLD_URL },
        }),
      ).toEqual({ kind: 'unchanged' });
    });

    it('replaces a Markdown Resource’s text by its URL, and refuses text kept inline', () => {
      const { authoring, session } = open(
        withA({ title: 'Notes', kind: 'markdown', content: { url: textAsset('Old') } }),
      );
      expect(
        authoring.complete(CANVAS, {
          kind: 'changed-content',
          resourceId: RESOURCE_A,
          content: { url: textAsset('Old'), source: '# Text kept inline' },
        }),
      ).toEqual({ kind: 'refused', refusal: { code: 'resource-content-invalid' } });
      expect(
        authoring.complete(CANVAS, {
          kind: 'changed-content',
          resourceId: RESOURCE_A,
          content: { url: textAsset('New') },
        }),
      ).toEqual({ kind: 'completed' });
      expect(
        session.getState().working.resources.find(({ id }) => id === RESOURCE_A)?.document,
      ).toEqual({ title: 'Notes', kind: 'markdown', content: { url: textAsset('New') } });
    });

    it('refuses content its kind’s schema refuses, and a Resource that is gone', () => {
      const { authoring, session } = open(imageSnapshot);
      const before = session.getState().working;
      expect(
        authoring.complete(CANVAS, {
          kind: 'changed-content',
          resourceId: RESOURCE_A,
          content: { url: 'data:image/png;base64,AAAA' },
        }),
      ).toEqual({ kind: 'refused', refusal: { code: 'resource-content-invalid' } });
      expect(
        authoring.complete(CANVAS, {
          kind: 'changed-content',
          resourceId: UNKNOWN_RESOURCE,
          content: { url: NEW_URL },
        }),
      ).toEqual({ kind: 'refused', refusal: { code: 'resource-not-found' } });
      expect(session.getState().working).toBe(before);
    });

    it('refuses a content commit that would change what the Resource references', () => {
      const { authoring } = open(
        withA({ title: 'A', kind: 'reference', content: { target: RESOURCE_B } }),
      );
      expect(
        authoring.complete(CANVAS, {
          kind: 'changed-content',
          resourceId: RESOURCE_A,
          content: { target: RESOURCE_C },
        }),
      ).toEqual({ kind: 'refused', refusal: { code: 'reference-target-immutable' } });
    });
  });

  /** An Image Resource's plugin keeps nothing per Map, so any Map content is refused by its schema. */
  it('refuses Map content an Image Resource’s plugin does not keep', () => {
    const { authoring, session } = open(
      withA({
        title: 'A',
        kind: 'image',
        content: { url: '/assets/47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU' },
      }),
    );
    const before = session.getState().working;
    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { shape: 'diamond' },
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'map-content-invalid' } });
    expect(session.getState().working).toBe(before);
  });

  /** A Space Resource's plugin keeps whether it is Open on each Map, and nothing else (ADR 0142). */
  it('keeps the Open a Space Resource’s plugin keeps per Map, and refuses any other Map content', () => {
    const { authoring, session } = open(
      withA({
        title: 'A',
        kind: 'space',
        content: {
          spaceId: uuidSchema.parse('00000000-0000-4000-8000-000000000095'),
          map: UNLOADED_MAP,
          graph: UNLOADED_GRAPH,
        },
      }),
    );
    const before = session.getState().working;
    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { shape: 'diamond' },
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'map-content-invalid' } });
    expect(session.getState().working).toBe(before);
    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-map-content',
        resourceId: RESOURCE_A,
        content: { open: true },
      }),
    ).toEqual({ kind: 'completed' });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]?.content).toEqual({
      open: true,
    });
  });

  /**
   * An Edit made while another installs answers `queued` (ADR 0042); the
   * settle callback is how its caller learns how it settled once the drain
   * reaches it (ADR 0142).
   */
  const queuedBehindRename = (
    authoring: ReturnType<typeof open>['authoring'],
    session: ReturnType<typeof open>['session'],
    content: JsonValue,
    settle: Settle,
  ): AuthoringResult | undefined => {
    let queued: AuthoringResult | undefined;
    let first = true;
    const unsubscribe = session.subscribe(() => {
      if (!first) return;
      first = false;
      queued = authoring.complete(
        CANVAS,
        { kind: 'changed-map-content', resourceId: RESOURCE_A, content },
        settle,
      );
    });
    try {
      authoring.complete(CANVAS, { kind: 'renamed-map', mapId: MAP_ID, title: 'Renamed' });
    } finally {
      unsubscribe();
    }
    return queued;
  };

  it('settles a queued Edit through its settle callback once the drain reaches it', () => {
    const { authoring, session } = open(urSnapshot);
    const settle = vi.fn();

    expect(queuedBehindRename(authoring, session, { shape: 'pill' }, settle)).toEqual({
      kind: 'queued',
    });

    expect(settle.mock.calls).toEqual([[{ kind: 'completed' }]]);
    expect(mapOf(session.getState().working, MAP_ID)?.positions[RESOURCE_A]?.content).toEqual({
      shape: 'pill',
    });
  });

  it('settles a queued Edit refused when the drain refuses it', () => {
    const { authoring, session } = open(urSnapshot);
    const settle = vi.fn();

    queuedBehindRename(authoring, session, { shape: 'hexagon' }, settle);

    expect(settle.mock.calls).toEqual([
      [{ kind: 'refused', refusal: { code: 'map-content-invalid' } }],
    ]);
  });

  it('answers at once, and never calls settle, for an Edit that is not queued', () => {
    const { authoring } = open(urSnapshot);
    const settle = vi.fn();
    expect(
      authoring.complete(
        CANVAS,
        { kind: 'changed-map-content', resourceId: RESOURCE_A, content: { shape: 'pill' } },
        settle,
      ),
    ).toEqual({ kind: 'completed' });
    expect(settle).not.toHaveBeenCalled();
  });

  it('refuses Map content the plugin refuses, changing nothing', () => {
    const { authoring, session } = open(urSnapshot);
    const before = session.getState().working;
    for (const content of [{ shape: 'hexagon' }, 'diamond', null]) {
      expect(
        authoring.complete(CANVAS, {
          kind: 'changed-map-content',
          resourceId: RESOURCE_A,
          content,
        }),
      ).toEqual({ kind: 'refused', refusal: { code: 'map-content-invalid' } });
    }
    expect(session.getState().working).toBe(before);
  });
});

describe('Add Reference Resource', () => {
  it('creates and places a Reference Resource on its Target, minting a neutral title when none was typed', () => {
    const { authoring, session } = openPositioned();

    expect(authoring.complete(CANVAS, createdReference(RESOURCE_A, CENTRE))).toEqual({
      kind: 'completed',
      createdResourceId: MINTED,
    });

    // The Target's own Title is never copied: a Reference Resource that arrived already
    // named after its Target gave the Space two Resources with one name by default.
    expect(session.getState().working.resources[2]).toEqual({
      id: MINTED,
      document: { title: 'Resource 1', kind: 'reference', content: { target: RESOURCE_A } },
    });
    expect(mapOf(session.getState().working, MAP_ID)?.positions[MINTED]).toEqual(CENTRE);
  });

  /**
   * Normalized as the schema normalizes it, not trimmed as a whole string.
   *
   * A Title is Title Lines, so a first line's leading whitespace is that line's
   * own and an interior line's trailing whitespace is out of a whole-string
   * trim's reach (ADR 0083). Creation and renaming write the same field, so the
   * same author bytes have to reach the same stored document whichever path
   * wrote them — the rename path already asks `normalizeTitle`.
   */
  it('keeps a title the author already entered, normalized the way a rename is', () => {
    const { authoring, session } = openPositioned();

    authoring.complete(CANVAS, createdReference(RESOURCE_A, CENTRE, '  Recap  \n  the week  '));

    expect(session.getState().working.resources[2]?.document).toEqual({
      title: '  Recap\n  the week',
      kind: 'reference',
      content: { target: RESOURCE_A },
    });
  });

  it('refuses a Target that is itself a Reference Resource, so no chain is ever authored', () => {
    const referenced: SpaceSnapshot = {
      ...positionedSnapshot,
      resources: [
        positionedSnapshot.resources[0]!,
        {
          id: RESOURCE_B,
          document: { title: 'A again', kind: 'reference', content: { target: RESOURCE_A } },
        },
      ],
    };
    const { authoring, session } = open(referenced);
    const before = session.getState().working;

    expect(authoring.complete(CANVAS, createdReference(RESOURCE_B, CENTRE))).toEqual({
      kind: 'refused',
      refusal: { code: 'reference-target-not-targetable', targetId: RESOURCE_B },
    });
    expect(session.getState().working).toBe(before);
  });

  it('refuses a Target the Space no longer holds', () => {
    const { authoring } = openPositioned();

    expect(authoring.complete(CANVAS, createdReference(UNKNOWN_RESOURCE, CENTRE))).toEqual({
      kind: 'refused',
      refusal: { code: 'reference-target-missing', targetId: UNKNOWN_RESOURCE },
    });
  });
});

describe('Add Graph', () => {
  it('chooses its colour against the owning Map’s Graphs and no other Map’s', () => {
    const snapshot: SpaceSnapshot = {
      ...positionedSnapshot,
      document: {
        ...positionedSnapshot.document,
        maps: [
          positionedSnapshot.document.maps![0]!,
          {
            id: OTHER_MAP_ID,
            title: 'Map 2',
            kind: 'positioned',
            positions: {
              [RESOURCE_A]: { x: 20, y: 30 },
              [RESOURCE_B]: { x: 310, y: 50 },
            },
            // The colour this Map's Graphs alone would choose, carried by
            // another Map, so counting it would choose something else.
            graphs: [
              {
                id: OTHER_GRAPH_ID,
                title: 'Other',
                color: nextGraphColor([BLUE]),
                headShape: 'arrow',
                edges: [],
              },
            ],
          },
        ],
      },
    };
    const { authoring, session } = open(snapshot);

    expect(authoring.complete(CANVAS, { kind: 'added-graph' })).toEqual({
      kind: 'completed',
      createdGraphId: MINTED,
    });

    expect(mapOf(session.getState().working, MAP_ID)?.graphs.at(-1)?.color).toBe(
      nextGraphColor([BLUE]),
    );
  });

  it('counts a Graph with no stored colour as the colour the Map draws for it', () => {
    const { authoring, session } = openPositioned();

    expect(authoring.complete(CANVAS, { kind: 'added-graph' })).toEqual({
      kind: 'completed',
      createdGraphId: MINTED,
    });

    // `Main` stores no colour and is drawn in the first slot, so the new Graph
    // is chosen against blue rather than against nothing.
    expect(mapOf(session.getState().working, MAP_ID)?.graphs.at(-1)?.color).toBe(
      nextGraphColor([BLUE]),
    );
    expect(nextGraphColor([BLUE])).not.toBe(BLUE);
  });

  it('appends, colours and activates one empty Graph without touching the others', () => {
    const { authoring, session, navigation } = openPositioned();

    expect(authoring.complete(CANVAS, { kind: 'added-graph' })).toEqual({
      kind: 'completed',
      createdGraphId: MINTED,
    });

    expect(graphsOf(session.getState().working)).toEqual([
      MAIN_GRAPH,
      {
        id: MINTED,
        title: 'Graph 1',
        color: nextGraphColor([BLUE]),
        headShape: 'arrow',
        edges: [],
      },
    ]);
    expect(mapOf(session.getState().working, MAP_ID)?.activeGraph).toBe(MINTED);
    expect(navigation.getState().activeGraphId).toBe(MINTED);
    expect(session.getState().working.resources).toEqual(positionedSnapshot.resources);
  });

  it('is literal and repeatable, so an already empty active Graph does not swallow it', () => {
    const { authoring, session } = openPositioned(mintingIds(MINTED, SECOND_MINTED));

    authoring.complete(CANVAS, { kind: 'added-graph' });
    authoring.complete(CANVAS, { kind: 'added-graph' });

    expect(graphsOf(session.getState().working).map((graph) => graph.title)).toEqual([
      'Main',
      'Graph 1',
      'Graph 2',
    ]);
  });
});

describe('Edit Graph', () => {
  it('replaces a Graph title', () => {
    const { authoring, session } = openPositioned();

    expect(
      authoring.complete(CANVAS, {
        kind: 'renamed-graph',
        graphId: GRAPH_ID,
        title: '  Deep dive  ',
      }),
    ).toEqual({ kind: 'completed' });
    expect(graphsOf(session.getState().working)[0]?.title).toBe('Deep dive');
  });

  it('refuses an empty Graph title and leaves the stored one alone', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, { kind: 'renamed-graph', graphId: GRAPH_ID, title: '   ' }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'graph-title-required' },
    });
    expect(session.getState().working).toBe(before);
  });

  it('treats a padded rename to the stored title as unchanged', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, { kind: 'renamed-graph', graphId: GRAPH_ID, title: ' Main ' }),
    ).toEqual({ kind: 'unchanged' });
    expect(session.getState().working).toBe(before);
  });

  it('stores a chosen colour and treats the current swatch as unchanged', () => {
    const { authoring, session } = openPositioned();

    expect(
      authoring.complete(CANVAS, {
        kind: 'recolored-graph',
        graphId: GRAPH_ID,
        color: GRAPH_PALETTE[3],
      }),
    ).toEqual({ kind: 'completed' });
    expect(graphsOf(session.getState().working)[0]?.color).toBe(GRAPH_PALETTE[3]);

    expect(
      authoring.complete(CANVAS, {
        kind: 'recolored-graph',
        graphId: GRAPH_ID,
        color: GRAPH_PALETTE[3],
      }),
    ).toEqual({ kind: 'unchanged' });
  });

  it('stores a chosen head shape and treats the current one as unchanged', () => {
    const { authoring, session } = openPositioned();
    const graph = graphsOf(session.getState().working)[0];
    if (graph === undefined) throw new Error('fixture has a Graph');
    const current = graphHeadShape(graph);
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-graph-head-shape',
        graphId: GRAPH_ID,
        headShape: current,
      }),
    ).toEqual({ kind: 'unchanged' });
    expect(session.getState().working).toBe(before);

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-graph-head-shape',
        graphId: GRAPH_ID,
        headShape: 'diamond',
      }),
    ).toEqual({ kind: 'completed' });
    expect(graphsOf(session.getState().working)[0]?.headShape).toBe('diamond');

    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-graph-head-shape',
        graphId: GRAPH_ID,
        headShape: 'diamond',
      }),
    ).toEqual({ kind: 'unchanged' });
  });

  it('treats arrow as the head shape of a Graph that stores none', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;
    const stored = graphsOf(before)[0];
    expect(stored).toBeDefined();
    expect(stored).not.toHaveProperty('headShape');
    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-graph-head-shape',
        graphId: GRAPH_ID,
        headShape: 'arrow',
      }),
    ).toEqual({ kind: 'unchanged' });
    expect(session.getState().working).toBe(before);
  });

  it('refuses a head shape for a Graph the Map does not own', () => {
    const { authoring } = openPositioned();
    expect(
      authoring.complete(CANVAS, {
        kind: 'changed-graph-head-shape',
        graphId: OTHER_GRAPH_ID,
        headShape: 'dot',
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'graph-not-owned' } });
  });
});

describe('Rename Map', () => {
  it('trims and replaces only the Map title', () => {
    const { authoring, session } = openPositioned();
    const before = mapOf(session.getState().working, MAP_ID);

    expect(
      authoring.complete(CANVAS, { kind: 'renamed-map', mapId: MAP_ID, title: '  Workshop  ' }),
    ).toEqual({
      kind: 'completed',
    });
    const after = mapOf(session.getState().working, MAP_ID);
    expect(after?.title).toBe('Workshop');
    expect(after?.id).toBe(before?.id);
    expect(after?.positions).toEqual(before?.positions);
    expect(after?.graphs).toEqual(before?.graphs);
  });

  it('refuses a blank title and treats the stored title with padding as unchanged', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, { kind: 'renamed-map', mapId: MAP_ID, title: '   ' }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'map-title-required' },
    });
    expect(session.getState().working).toBe(before);
    expect(
      authoring.complete(CANVAS, { kind: 'renamed-map', mapId: MAP_ID, title: ' Map 1 ' }),
    ).toEqual({
      kind: 'unchanged',
    });
  });

  /**
   * The Edit is addressed by Map id, as Rename Graph is by Graph id. Without
   * that the rename lands on whichever Map the resolver happens to answer,
   * so a draft begun on one Map and completed after the drawing Map
   * changed writes the title onto a Map the author never named.
   */
  it('refuses a rename addressed to a Map other than the one drawing', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, {
        kind: 'renamed-map',
        mapId: OTHER_MAP_ID,
        title: 'Workshop',
      }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'map-not-found' },
    });
    expect(session.getState().working).toBe(before);
  });
});

/**
 * The one Edit on the Space document above any Map.
 *
 * It is grouped with Add Map and Delete Map rather than with Rename
 * Map and Rename Graph, because those two write inside the drawing Map
 * and this writes the key beside `maps`. What that buys is asserted below:
 * the Edit needs no reported placement, and it moves nothing.
 */
describe('Rename Space', () => {
  it('trims and replaces only the Space title', () => {
    const { authoring, session } = openPositioned();

    expect(
      authoring.complete(CANVAS, { kind: 'renamed-space', title: '  Second draft  ' }),
    ).toEqual({
      kind: 'completed',
    });
    const after = session.getState().working;
    expect(after.document.title).toBe('Second draft');
    expect(after.resources).toEqual(positionedSnapshot.resources);
    expect(after.document.maps).toEqual(positionedSnapshot.document.maps);
    expect(after.document.defaultMap).toBe(MAP_ID);
  });

  /**
   * **The emphasised Graph is Navigation's answer, and a rename must not retake it.**
   *
   * Activating a Graph is not an Edit (ADR 0028), so the Graph a reader is
   * looking at routinely differs from the `activeGraph` the Map stores. An
   * Edit that re-resolves from the Map would therefore make a rename of the
   * Space activate a different Graph — moving the emphasis, the Dock's Graph
   * cluster and the product URL for a change that wrote only `document.title`.
   * `created-map` re-resolves because it lands the reader in a different
   * Map; this one lands nowhere.
   */
  it('leaves the Active Graph where Navigation put it', () => {
    const twoGraphs: SpaceSnapshot = {
      ...positionedSnapshot,
      document: {
        ...positionedSnapshot.document,
        maps: [
          {
            ...positionedSnapshot.document.maps![0]!,
            graphs: [MAIN_GRAPH, { id: OTHER_GRAPH_ID, title: 'Aside', edges: [] }],
            // Stored as the first, so re-resolving and preserving give different
            // answers and the assertion below can tell them apart.
            activeGraph: GRAPH_ID,
          },
        ],
      },
    };
    const { authoring, navigation } = open(twoGraphs);
    navigation.activateGraph(OTHER_GRAPH_ID);

    expect(authoring.complete(CANVAS, { kind: 'renamed-space', title: 'Renamed' })).toEqual({
      kind: 'completed',
    });

    expect(navigation.getState().activeGraphId).toBe(OTHER_GRAPH_ID);
    expect(navigation.getState().selectedMapId).toBe(MAP_ID);
  });

  it('refuses a blank Space title and treats the stored title with padding as unchanged', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;

    expect(authoring.complete(CANVAS, { kind: 'renamed-space', title: '' })).toEqual({
      kind: 'refused',
      refusal: { code: 'space-title-required' },
    });
    expect(authoring.complete(CANVAS, { kind: 'renamed-space', title: '  \t ' })).toEqual({
      kind: 'refused',
      refusal: { code: 'space-title-required' },
    });
    expect(authoring.complete(CANVAS, { kind: 'renamed-space', title: ' Space ' })).toEqual({
      kind: 'unchanged',
    });
    expect(session.getState().working).toBe(before);
  });

  /**
   * A Space's name is not written into a Map, so a rename has no geometry
   * to wait on — the same standing Add Map and Delete Map have.
   */
  it('does not require the current canvas placement to resolve', () => {
    const { authoring, session } = open();

    expect(
      authoring.complete(CANVAS, { kind: 'renamed-space', title: 'Before any layout' }),
    ).toEqual({
      kind: 'completed',
    });
    expect(session.getState().working.document.title).toBe('Before any layout');
  });

  /**
   * The Map rides through a rename unchanged — `renamed-space` writes only
   * `document.title` — so every Open state and size survives it too, with
   * nothing narrower than the whole Map in the way to drop it.
   */
  it('leaves an Open Resource and every size exactly as they were', () => {
    const opened: SpaceSnapshot = {
      ...positionedSnapshot,
      document: {
        ...positionedSnapshot.document,
        maps: [
          {
            ...positionedSnapshot.document.maps![0]!,
            positions: {
              [RESOURCE_A]: { x: 10, y: 20, size: { width: 500, height: 300 } },
              [RESOURCE_B]: {
                x: 300,
                y: 40,
                content: { open: true },
                size: { width: 640, height: 360 },
              },
            },
          },
        ],
      },
    };
    const { authoring, session } = open(opened);

    expect(authoring.complete(CANVAS, { kind: 'renamed-space', title: 'Renamed' })).toEqual({
      kind: 'completed',
    });

    expect(mapOf(session.getState().working, MAP_ID)).toEqual(mapOf(opened, MAP_ID));
  });

  /**
   * The title rides inside the `document` JSON the ordinary commit path already
   * carries, so the round trip needs no migration — only the proof that it is
   * really there when the Space is read back.
   */
  it('survives a commit and a reload', async () => {
    const loaded = { snapshot: positionedSnapshot, revision: 3n, exportedRevision: null };
    const backend = MemorySpaceBackend.asMeta(loaded);
    const session = openSpaceSession(backend, loaded);
    const { authoring } = composeApp({
      spaceSession: session,
      selection: MAP_ID,
      newId: mintingIds(MINTED),
    });

    expect(authoring.complete(CANVAS, { kind: 'renamed-space', title: 'Stored name' })).toEqual({
      kind: 'completed',
    });
    await vi.waitFor(() => expect(session.getState().persistence.kind).toBe('settled'));

    const stored = await backend.loadSpace(SPACE_ID);
    expect(stored?.snapshot.document.title).toBe('Stored name');

    // Reload: a fresh session and composition over exactly what was stored.
    const reopened = composeApp({
      spaceSession: openSpaceSession(backend, stored!),
      selection: MAP_ID,
      newId: mintingIds(MINTED),
    });
    expect(reopened.currentSpace().title).toBe('Stored name');
  });
});

describe('Graph ownership', () => {
  it('refuses a Graph another Map owns, although the Space plainly holds it', () => {
    const twoMaps: SpaceSnapshot = {
      ...positionedSnapshot,
      document: {
        ...positionedSnapshot.document,
        maps: [
          positionedSnapshot.document.maps![0]!,
          {
            id: OTHER_MAP_ID,
            title: 'Map 2',
            kind: 'positioned',
            positions: { [RESOURCE_A]: { x: 0, y: 400 } },
            graphs: [{ id: OTHER_GRAPH_ID, title: 'Aside', edges: [] }],
          },
        ],
      },
    };
    const { authoring } = open(twoMaps);

    expect(
      authoring.complete(CANVAS, {
        kind: 'renamed-graph',
        graphId: OTHER_GRAPH_ID,
        title: 'Renamed',
      }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'graph-not-owned' },
    });
  });
});

describe('Edge lifecycle', () => {
  it('refuses an Edge the Graph no longer holds', () => {
    const { authoring } = openPositioned();

    expect(
      authoring.complete(CANVAS, {
        kind: 'deleted-edge',
        graphId: GRAPH_ID,
        edge: { from: RESOURCE_B, to: RESOURCE_A },
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'edge-not-found' } });
  });

  it('deletes one Edge and leaves the Graph standing, empty', () => {
    const { authoring, session, navigation } = openPositioned();

    expect(
      authoring.complete(CANVAS, {
        kind: 'deleted-edge',
        graphId: GRAPH_ID,
        edge: { from: RESOURCE_A, to: RESOURCE_B },
      }),
    ).toEqual({ kind: 'completed' });

    // Removing the last Edge keeps the Graph: only Delete Graph removes one.
    expect(graphsOf(session.getState().working)).toEqual([
      { id: GRAPH_ID, title: 'Main', edges: [] },
    ]);
    expect(navigation.getState().activeGraphId).toBe(GRAPH_ID);
  });
});

describe('Edge Title', () => {
  const AB = { from: RESOURCE_A, to: RESOURCE_B } as const;
  const BC = { from: RESOURCE_B, to: RESOURCE_C } as const;

  /** A Map of three Resources whose Graph holds `edges`, in that order. */
  const withEdges = (edges: Graph['edges']): SpaceSnapshot => ({
    ...positionedSnapshot,
    resources: [
      ...positionedSnapshot.resources,
      {
        id: RESOURCE_C,
        document: { title: 'C', kind: 'markdown', content: { url: textAsset('C') } },
      },
    ],
    document: {
      ...positionedSnapshot.document,
      maps: [
        {
          ...positionedSnapshot.document.maps![0]!,
          positions: {
            [RESOURCE_A]: { x: 10, y: 20 },
            [RESOURCE_B]: { x: 300, y: 40 },
            [RESOURCE_C]: { x: 600, y: 40 },
          },
          graphs: [{ id: GRAPH_ID, title: 'Main', edges }],
        },
      ],
    },
  });

  const edgesOf = (snapshot: SpaceSnapshot) => graphsOf(snapshot)[0]?.edges;

  describe('titled-edge', () => {
    it('sets a Title on an untitled Edge', () => {
      const { authoring, session } = open(withEdges([AB]));

      expect(
        authoring.complete(CANVAS, {
          kind: 'titled-edge',
          graphId: GRAPH_ID,
          edge: AB,
          title: 'On success',
        }),
      ).toEqual({ kind: 'completed' });
      expect(edgesOf(session.getState().working)).toEqual([{ ...AB, title: 'On success' }]);
    });

    it('renames a titled Edge and keeps its Title hidden', () => {
      const { authoring, session } = open(
        withEdges([{ ...AB, title: 'Before', titleHidden: true }]),
      );

      expect(
        authoring.complete(CANVAS, {
          kind: 'titled-edge',
          graphId: GRAPH_ID,
          edge: AB,
          title: 'After',
        }),
      ).toEqual({ kind: 'completed' });
      expect(edgesOf(session.getState().working)).toEqual([
        { ...AB, title: 'After', titleHidden: true },
      ]);
    });

    it('stores the draft trimmed', () => {
      const { authoring, session } = open(withEdges([AB]));

      authoring.complete(CANVAS, {
        kind: 'titled-edge',
        graphId: GRAPH_ID,
        edge: AB,
        title: '  Retry \t',
      });
      expect(edgesOf(session.getState().working)).toEqual([{ ...AB, title: 'Retry' }]);
    });

    it.each(['', '   '])(
      'clears the Title and titleHidden with it when the draft is %j',
      (title) => {
        const { authoring, session } = open(
          withEdges([{ ...AB, title: 'Hidden', titleHidden: true }]),
        );

        expect(
          authoring.complete(CANVAS, { kind: 'titled-edge', graphId: GRAPH_ID, edge: AB, title }),
        ).toEqual({ kind: 'completed' });
        expect(edgesOf(session.getState().working)).toEqual([AB]);
      },
    );

    it('is unchanged when the trimmed draft is the stored Title', () => {
      const { authoring, session } = open(withEdges([{ ...AB, title: 'Same' }]));
      const before = session.getState().working;

      expect(
        authoring.complete(CANVAS, {
          kind: 'titled-edge',
          graphId: GRAPH_ID,
          edge: AB,
          title: ' Same ',
        }),
      ).toEqual({ kind: 'unchanged' });
      expect(session.getState().working).toBe(before);
    });

    it('is unchanged when clearing an Edge that has no Title', () => {
      const { authoring, session } = open(withEdges([AB]));
      const before = session.getState().working;

      expect(
        authoring.complete(CANVAS, { kind: 'titled-edge', graphId: GRAPH_ID, edge: AB, title: '' }),
      ).toEqual({ kind: 'unchanged' });
      expect(session.getState().working).toBe(before);
    });

    // A trailing break is refused too, rather than trimmed away as whitespace.
    it.each(['First\nSecond', 'First\rSecond', 'Trailing\n'])(
      'refuses a draft with a line break rather than folding it: %j',
      (title) => {
        const { authoring, session } = open(withEdges([AB]));
        const before = session.getState().working;

        expect(
          authoring.complete(CANVAS, { kind: 'titled-edge', graphId: GRAPH_ID, edge: AB, title }),
        ).toEqual({ kind: 'refused', refusal: { code: EDGE_TITLE_ONE_LINE } });
        expect(session.getState().working).toBe(before);
      },
    );

    it('finds its Edge by endpoints, so a stale Title on the completion still lands', () => {
      const { authoring, session } = open(withEdges([{ ...AB, title: 'Current' }]));

      expect(
        authoring.complete(CANVAS, {
          kind: 'titled-edge',
          graphId: GRAPH_ID,
          edge: { ...AB, title: 'Stale', titleHidden: true },
          title: 'Next',
        }),
      ).toEqual({ kind: 'completed' });
      expect(edgesOf(session.getState().working)).toEqual([{ ...AB, title: 'Next' }]);
    });

    it('keeps the Edge where it was in its Graph', () => {
      const { authoring, session } = open(withEdges([AB, BC]));

      authoring.complete(CANVAS, {
        kind: 'titled-edge',
        graphId: GRAPH_ID,
        edge: AB,
        title: 'First',
      });
      expect(edgesOf(session.getState().working)).toEqual([{ ...AB, title: 'First' }, BC]);
    });

    it('refuses an Edge deleted since the surface held it', () => {
      const { authoring } = open(withEdges([AB]));
      authoring.complete(CANVAS, { kind: 'deleted-edge', graphId: GRAPH_ID, edge: AB });

      expect(
        authoring.complete(CANVAS, {
          kind: 'titled-edge',
          graphId: GRAPH_ID,
          edge: AB,
          title: 'Late',
        }),
      ).toEqual({ kind: 'refused', refusal: { code: 'edge-not-found' } });
    });

    it('refuses a Graph this Map does not own', () => {
      const { authoring } = open(withEdges([AB]));

      expect(
        authoring.complete(CANVAS, {
          kind: 'titled-edge',
          graphId: UNKNOWN_GRAPH,
          edge: AB,
          title: 'X',
        }),
      ).toEqual({ kind: 'refused', refusal: { code: 'graph-not-owned' } });
    });
  });

  describe('hid-edge-title and showed-edge-title', () => {
    it('hides a titled Edge’s Title', () => {
      const { authoring, session } = open(withEdges([{ ...AB, title: 'Shown' }, BC]));

      expect(
        authoring.complete(CANVAS, { kind: 'hid-edge-title', graphId: GRAPH_ID, edge: AB }),
      ).toEqual({
        kind: 'completed',
      });
      expect(edgesOf(session.getState().working)).toEqual([
        { ...AB, title: 'Shown', titleHidden: true },
        BC,
      ]);
    });

    it('shows a hidden Title by removing the key, never writing false', () => {
      const { authoring, session } = open(
        withEdges([{ ...AB, title: 'Hidden', titleHidden: true }]),
      );

      expect(
        authoring.complete(CANVAS, { kind: 'showed-edge-title', graphId: GRAPH_ID, edge: AB }),
      ).toEqual({ kind: 'completed' });
      const [edge] = edgesOf(session.getState().working) ?? [];
      expect(edge).toEqual({ ...AB, title: 'Hidden' });
      expect(edge !== undefined && 'titleHidden' in edge).toBe(false);
    });

    it('refuses hiding the Title of an Edge that has none', () => {
      const { authoring } = open(withEdges([AB]));

      expect(
        authoring.complete(CANVAS, { kind: 'hid-edge-title', graphId: GRAPH_ID, edge: AB }),
      ).toEqual({
        kind: 'refused',
        refusal: { code: 'edge-title-required' },
      });
    });

    it('is unchanged hiding a hidden Title or showing a shown one', () => {
      const hidden = open(withEdges([{ ...AB, title: 'Hidden', titleHidden: true }]));
      expect(
        hidden.authoring.complete(CANVAS, { kind: 'hid-edge-title', graphId: GRAPH_ID, edge: AB }),
      ).toEqual({ kind: 'unchanged' });

      const shown = open(withEdges([{ ...AB, title: 'Shown' }]));
      expect(
        shown.authoring.complete(CANVAS, {
          kind: 'showed-edge-title',
          graphId: GRAPH_ID,
          edge: AB,
        }),
      ).toEqual({ kind: 'unchanged' });

      // An untitled Edge has nothing hidden, so showing it is already true.
      const untitled = open(withEdges([AB]));
      expect(
        untitled.authoring.complete(CANVAS, {
          kind: 'showed-edge-title',
          graphId: GRAPH_ID,
          edge: AB,
        }),
      ).toEqual({ kind: 'unchanged' });
    });

    it('reads the stored Edge, not the stale one the completion carries', () => {
      const { authoring, session } = open(withEdges([{ ...AB, title: 'Current' }]));

      expect(
        authoring.complete(CANVAS, {
          kind: 'hid-edge-title',
          graphId: GRAPH_ID,
          edge: { ...AB, title: 'Stale', titleHidden: true },
        }),
      ).toEqual({ kind: 'completed' });
      expect(edgesOf(session.getState().working)).toEqual([
        { ...AB, title: 'Current', titleHidden: true },
      ]);
    });

    it.each(['hid-edge-title', 'showed-edge-title'] as const)(
      '%s refuses a Graph this Map does not own, and an Edge deleted since',
      (kind) => {
        const { authoring } = open(withEdges([{ ...AB, title: 'T' }]));

        expect(authoring.complete(CANVAS, { kind, graphId: UNKNOWN_GRAPH, edge: AB })).toEqual({
          kind: 'refused',
          refusal: { code: 'graph-not-owned' },
        });
        authoring.complete(CANVAS, { kind: 'deleted-edge', graphId: GRAPH_ID, edge: AB });
        expect(authoring.complete(CANVAS, { kind, graphId: GRAPH_ID, edge: AB })).toEqual({
          kind: 'refused',
          refusal: { code: 'edge-not-found' },
        });
      },
    );
  });

  describe('Edits that rebuild an Edge keep its Title', () => {
    it('removing a Resource from the Map keeps a titled survivor whole', () => {
      const survivor = { ...BC, title: 'Stays', titleHidden: true } as const;
      const { authoring, session } = open(withEdges([{ ...AB, title: 'Goes' }, survivor]));

      expect(
        authoring.complete(CANVAS, {
          kind: 'removed-resource-from-map',
          resourceIds: [RESOURCE_A],
        }),
      ).toEqual({ kind: 'completed' });
      expect(edgesOf(session.getState().working)).toEqual([survivor]);
    });

    it('drawing an existing titled Edge again changes nothing', () => {
      const titled = { ...AB, title: 'Kept' } as const;
      const { authoring, session } = open(withEdges([titled]));

      authoring.complete(CANVAS, { kind: 'connected-resources', from: RESOURCE_A, to: RESOURCE_B });
      expect(edgesOf(session.getState().working)).toEqual([titled]);
    });
  });
});

/**
 * The one eligibility query behind every Edge gesture.
 *
 * What it buys is that a gesture the canvas offers cannot be one the Edit
 * silently drops: each case below asks eligibility *and* completes the same
 * proposal, and the two have to agree. The reasons are asserted verbatim —
 * only Authoring knows which rule was hit, and that sentence is what the
 * surface shows.
 */
describe('Edge eligibility', () => {
  it('offers a connection the completion accepts', () => {
    const { authoring } = openPositioned();

    expect(
      authoring.edgeEligibility(CANVAS, { kind: 'connect', from: RESOURCE_B, to: RESOURCE_A }),
    ).toEqual({
      kind: 'eligible',
    });
    expect(
      authoring.complete(CANVAS, { kind: 'connected-resources', from: RESOURCE_B, to: RESOURCE_A }),
    ).toEqual({
      kind: 'completed',
    });
  });

  it('refuses a duplicate with the reason the completion gives', () => {
    const { authoring } = openPositioned();

    const refusal = { kind: 'refused', refusal: { code: 'edge-already-exists' } };
    expect(
      authoring.edgeEligibility(CANVAS, { kind: 'connect', from: RESOURCE_A, to: RESOURCE_B }),
    ).toEqual(refusal);
    expect(
      authoring.complete(CANVAS, { kind: 'connected-resources', from: RESOURCE_A, to: RESOURCE_B }),
    ).toEqual(refusal);
  });

  it('offers a self-Edge and a cycle, which are legal authored structure', () => {
    const { authoring } = openPositioned();

    expect(
      authoring.edgeEligibility(CANVAS, { kind: 'connect', from: RESOURCE_A, to: RESOURCE_A }),
    ).toEqual({
      kind: 'eligible',
    });
    expect(
      authoring.edgeEligibility(CANVAS, { kind: 'connect', from: RESOURCE_B, to: RESOURCE_A }),
    ).toEqual({
      kind: 'eligible',
    });
  });

  it('refuses a Resource the selected Map does not hold', () => {
    const sparse: SpaceSnapshot = {
      ...positionedSnapshot,
      resources: [
        ...positionedSnapshot.resources,
        {
          id: RESOURCE_C,
          document: { title: 'C', kind: 'markdown', content: { url: textAsset('C') } },
        },
      ],
    };
    const { authoring } = open(sparse);

    expect(
      authoring.edgeEligibility(CANVAS, { kind: 'connect', from: RESOURCE_A, to: RESOURCE_C }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'edge-resource-outside-map' },
    });
    expect(
      authoring.edgeEligibility(CANVAS, { kind: 'create-and-connect', from: RESOURCE_C }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'edge-resource-outside-map' },
    });
  });

  /**
   * An empty drop's Resource does not exist yet, so it can duplicate nothing. The
   * two connecting proposals therefore diverge on exactly one rule, and this is
   * the case that would go unnoticed if they were folded into one query.
   */
  it('offers an empty drop from a Resource whose every existing Edge is taken', () => {
    const { authoring } = openPositioned();

    expect(
      authoring.edgeEligibility(CANVAS, { kind: 'connect', from: RESOURCE_A, to: RESOURCE_B }).kind,
    ).toBe('refused');
    expect(
      authoring.edgeEligibility(CANVAS, { kind: 'create-and-connect', from: RESOURCE_A }),
    ).toEqual({
      kind: 'eligible',
    });
  });
});

describe('Map membership', () => {
  /** A Space holding a third Resource the Map does not place. */
  const sparse: SpaceSnapshot = {
    ...positionedSnapshot,
    resources: [
      ...positionedSnapshot.resources,
      {
        id: RESOURCE_C,
        document: { title: 'C', kind: 'markdown', content: { url: textAsset('C') } },
      },
    ],
  };

  it('adds an absent Space Resource at a deliberate position and infers no Edge', () => {
    const { authoring, session } = open(sparse);

    expect(
      authoring.complete(CANVAS, {
        kind: 'added-resource-to-map',
        resourceId: RESOURCE_C,
        anchor: CENTRE,
      }),
    ).toEqual({ kind: 'completed' });

    expect(mapOf(session.getState().working, MAP_ID)?.positions).toEqual({
      [RESOURCE_A]: { x: 10, y: 20 },
      [RESOURCE_B]: { x: 300, y: 40 },
      [RESOURCE_C]: CENTRE,
    });
    expect(graphsOf(session.getState().working)).toEqual([MAIN_GRAPH]);
  });

  it('refuses a Resource the Space no longer holds', () => {
    const { authoring } = openPositioned();

    expect(
      authoring.complete(CANVAS, {
        kind: 'added-resource-to-map',
        resourceId: UNKNOWN_RESOURCE,
        anchor: CENTRE,
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'resource-not-found' } });
  });

  it('refuses a Resource the Map already holds', () => {
    const { authoring } = openPositioned();

    expect(
      authoring.complete(CANVAS, {
        kind: 'added-resource-to-map',
        resourceId: RESOURCE_A,
        anchor: CENTRE,
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'resource-already-in-map' } });
  });

  it('refuses removing a Resource the Map does not hold', () => {
    const { authoring } = open(sparse);

    expect(
      authoring.complete(CANVAS, { kind: 'removed-resource-from-map', resourceIds: [RESOURCE_C] }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'resource-not-in-map' },
    });
  });
});

describe('Delete Resource from Space', () => {
  it('refuses a Resource its Reference Resources still point at, naming them', () => {
    const referenced: SpaceSnapshot = {
      ...positionedSnapshot,
      resources: [
        positionedSnapshot.resources[0]!,
        {
          id: RESOURCE_B,
          document: { title: 'A again', kind: 'reference', content: { target: RESOURCE_A } },
        },
      ],
    };
    const { authoring, session } = open(referenced);
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: RESOURCE_A }),
    ).toEqual({
      kind: 'refused',
      refusal: {
        code: 'resource-has-references',
        referenceTitles: ['A again'],
      },
    });
    expect(session.getState().working).toBe(before);
  });

  /*
   * The Space Resources naming a Space own it together (ADR 0074), so deleting
   * the last one deletes that Space and the closure below it — one coordinated multi-Space Edit,
   * which is the session registry's and not a single-Space update this seam can
   * make. Completing it here stores a Space whose target is unreachable, and
   * aggregate intake refuses that commit permanently with the Resource already gone
   * from the working state, leaving the author nothing to correct.
   */
  it('refuses deleting a Space Resource rather than orphaning the Space it owns', () => {
    const linked: SpaceSnapshot = {
      ...positionedSnapshot,
      resources: [
        positionedSnapshot.resources[0]!,
        {
          id: RESOURCE_B,
          document: {
            title: 'Nested Space',
            kind: 'space',
            content: { spaceId: UNKNOWN_RESOURCE, map: UNLOADED_MAP, graph: UNLOADED_GRAPH },
          },
        },
      ],
    };
    const { authoring, session } = open(linked);
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: RESOURCE_B }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'space-resource-deletion-unsupported' },
    });
    expect(session.getState().working).toBe(before);
  });

  /*
   * While the aggregate holds a Space only because a plugin is missing, the
   * store refuses a commit deleting the last Resource of a missing kind
   * (ADR 0142). Refused here, the deletion never reaches the working state, so
   * the Space's later Edits still commit.
   */
  describe('of a missing kind while a missing plugin holds a Space', () => {
    const kind = 'vnd.example.diagram';
    if (!isMissingKindId(kind)) throw new Error(`${kind} is drawn by a plugin in this build`);
    const unplugged = (id: UUID) => ({ id, document: { title: 'Diagram', kind, content: {} } });
    const heldSpace = uuidSchema.parse('00000000-0000-4000-8000-0000000000e1');
    const openHolding = (snapshot: SpaceSnapshot, holdsSpace: boolean) => {
      const loaded = { snapshot, revision: 0n, exportedRevision: null };
      const session = openSpaceSession(MemorySpaceBackend.asMeta(loaded), loaded);
      const { authoring } = composeApp({
        spaceSession: session,
        selection: MAP_ID,
        newId: mintingIds(MINTED),
        heldSpaceIds: holdsSpace ? [heldSpace] : [],
      });
      return { authoring, session };
    };
    const holding = (...ids: UUID[]): SpaceSnapshot => ({
      ...positionedSnapshot,
      resources: [...positionedSnapshot.resources, ...ids.map(unplugged)],
    });

    it('refuses deleting the last one, naming its kind, and leaves the working state', () => {
      const { authoring, session } = openHolding(holding(RESOURCE_C), true);
      const before = session.getState().working;

      expect(
        authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: RESOURCE_C }),
      ).toEqual({ kind: 'refused', refusal: { code: 'missing-plugin-holds-space', kind } });
      expect(session.getState().working).toBe(before);
    });

    it('deletes one while another of a missing kind remains in the Space', () => {
      const { authoring, session } = openHolding(holding(RESOURCE_C, MINTED), true);

      expect(
        authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: RESOURCE_C }),
      ).toEqual({ kind: 'completed' });
      expect(session.getState().working.resources.map(({ id }) => id)).not.toContain(RESOURCE_C);
    });

    it('deletes the last one where no Space is held', () => {
      const { authoring } = openHolding(holding(RESOURCE_C), false);

      expect(
        authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: RESOURCE_C }),
      ).toEqual({ kind: 'completed' });
    });
  });

  it('refuses deleting a Space Resource a Reference Resource targets as a Space Resource deletion', () => {
    // Decided before the Reference Resource rule: the cascade a Space Resource
    // owes is the session registry's whether or not anything targets it.
    const referencedSpace: SpaceSnapshot = {
      ...positionedSnapshot,
      resources: [
        {
          id: RESOURCE_A,
          document: {
            title: 'Nested Space',
            kind: 'space',
            content: { spaceId: UNKNOWN_RESOURCE, map: UNLOADED_MAP, graph: UNLOADED_GRAPH },
          },
        },
        {
          id: RESOURCE_B,
          document: { title: 'A again', kind: 'reference', content: { target: RESOURCE_A } },
        },
      ],
    };
    const { authoring, session } = open(referencedSpace);
    const before = session.getState().working;

    expect(
      authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: RESOURCE_A }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'space-resource-deletion-unsupported' },
    });
    expect(session.getState().working).toBe(before);
  });

  it('deletes a Reference Resource and leaves its Target untouched', () => {
    const referenced: SpaceSnapshot = {
      ...positionedSnapshot,
      resources: [
        positionedSnapshot.resources[0]!,
        {
          id: RESOURCE_B,
          document: { title: 'A again', kind: 'reference', content: { target: RESOURCE_A } },
        },
      ],
    };
    const { authoring, session } = open(referenced);

    expect(
      authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: RESOURCE_B }),
    ).toEqual({
      kind: 'completed',
    });
    expect(session.getState().working.resources).toEqual([positionedSnapshot.resources[0]]);
  });

  it('removing a Resource from one Map is never blocked by an incoming Reference Resource', () => {
    const referenced: SpaceSnapshot = {
      ...positionedSnapshot,
      resources: [
        positionedSnapshot.resources[0]!,
        {
          id: RESOURCE_B,
          document: { title: 'A again', kind: 'reference', content: { target: RESOURCE_A } },
        },
      ],
    };
    const { authoring, session } = open(referenced);

    expect(
      authoring.complete(CANVAS, { kind: 'removed-resource-from-map', resourceIds: [RESOURCE_A] }),
    ).toEqual({
      kind: 'completed',
    });
    expect(session.getState().working.resources).toEqual(referenced.resources);
  });

  it('refuses a Resource the Space no longer holds', () => {
    const { authoring } = openPositioned();

    expect(
      authoring.complete(CANVAS, { kind: 'deleted-resource', resourceId: UNKNOWN_RESOURCE }),
    ).toEqual({
      kind: 'refused',
      refusal: { code: 'resource-not-found' },
    });
  });
});

describe('Keep local', () => {
  /**
   * The pair to Retry, and the same rule: it commits the *newest* complete
   * working Space rather than the snapshot that first hit the conflict. The
   * Edit made while the conflict stood is what proves it — assembling the
   * snapshot in the caller is exactly how that Edit gets dropped.
   */
  it('commits the newest working Space, including Edits made during the conflict', async () => {
    const remote: SpaceSnapshot = {
      ...positionedSnapshot,
      document: { ...positionedSnapshot.document, title: 'Stored' },
    };
    const backend = MemorySpaceBackend.asMeta({
      snapshot: remote,
      revision: 4n,
      exportedRevision: null,
    });
    const local = { snapshot: positionedSnapshot, revision: 3n, exportedRevision: null };
    const session = openSpaceSession(backend, local);
    const { authoring } = composeApp({
      spaceSession: session,
      selection: MAP_ID,
    });

    authoring.complete(CANVAS, {
      kind: 'renamed-graph',
      graphId: GRAPH_ID,
      title: 'Before conflict',
    });
    await vi.waitFor(() => expect(session.getState().persistence.kind).toBe('conflicted'));

    // A later Edit, legal while the conflict stands.
    expect(authoring.complete(CANVAS, { kind: 'added-graph' })).toMatchObject({
      kind: 'completed',
    });

    authoring.keepLocalWork();
    await vi.waitFor(() => expect(session.getState().persistence.kind).toBe('settled'));

    const stored = await backend.loadSpace(SPACE_ID);
    expect(graphsOf(stored!.snapshot).map((graph) => graph.title)).toEqual([
      'Before conflict',
      'Graph 1',
    ]);
  });

  it('does nothing outside a conflict', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState();

    authoring.keepLocalWork();

    expect(session.getState()).toBe(before);
  });
});

describe('Stale identities', () => {
  it('refuses an operation naming a Graph nothing owns', () => {
    const { authoring } = openPositioned();

    expect(
      authoring.complete(CANVAS, {
        kind: 'renamed-graph',
        graphId: UNKNOWN_GRAPH,
        title: 'Renamed',
      }),
    ).toEqual({ kind: 'refused', refusal: { code: 'graph-not-owned' } });
  });
});

describe('connecting Resources on an embedded Map', () => {
  const SHOWN_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000023');
  const other = {
    id: OTHER_MAP_ID,
    title: 'Other Map',
    kind: 'positioned' as const,
    positions: {
      [RESOURCE_A]: { x: 500, y: 600 },
      [RESOURCE_C]: { x: 800, y: 600 },
    },
    graphs: [
      { id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] },
      { id: SHOWN_GRAPH_ID, title: 'Shown Graph', edges: [] },
    ],
    activeGraph: OTHER_GRAPH_ID,
  };
  const withOther = {
    ...positionedSnapshot,
    document: {
      ...positionedSnapshot.document,
      maps: [...(positionedSnapshot.document.maps ?? []), other],
    },
    resources: [
      ...positionedSnapshot.resources,
      {
        id: RESOURCE_C,
        document: { title: 'C', kind: 'markdown' as const, content: { url: textAsset('C') } },
      },
    ],
  };
  it('refuses a drawing whose Graph no longer belongs to its Map without changing the Space', () => {
    const { session, authoring } = open(withOther);
    const before = session.getState().working;
    expect(
      authoring.complete(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: UNKNOWN_GRAPH },
        { kind: 'changed-map-content', resourceId: RESOURCE_A, content: { open: true } },
      ),
    ).toEqual({ kind: 'refused', refusal: { code: 'graph-not-owned' } });
    expect(session.getState().working).toBe(before);
  });
  it('creates and connects in the explicitly drawn Map and Graph without changing Navigation', () => {
    const { session, navigation, authoring } = open(withOther);
    const initialNavigation = navigation.getState();
    const context = { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: SHOWN_GRAPH_ID } as const;

    expect(
      authoring.edgeEligibility(context, { kind: 'create-and-connect', from: RESOURCE_A }),
    ).toEqual({ kind: 'eligible' });
    expect(
      authoring.complete(context, {
        kind: 'create-and-connect',
        from: RESOURCE_A,
        position: { x: 950, y: 650 },
      }),
    ).toEqual({ kind: 'completed', createdResourceId: MINTED });
    expect(navigation.getState()).toEqual(initialNavigation);
    expect(mapOf(session.getState().working, MAP_ID)).toEqual(mapOf(positionedSnapshot, MAP_ID));
    expect(mapOf(session.getState().working, OTHER_MAP_ID)?.positions[MINTED]).toEqual({
      x: 950,
      y: 650,
    });
    expect(mapOf(session.getState().working, OTHER_MAP_ID)?.graphs[1]?.edges).toEqual([
      { from: RESOURCE_A, to: MINTED },
    ]);
  });
  it('uses the drawn Graph for both duplicate eligibility and completed connections', () => {
    const { authoring } = open(withOther);
    const context = { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: SHOWN_GRAPH_ID } as const;
    const proposal = { kind: 'connect' as const, from: RESOURCE_A, to: RESOURCE_C };
    expect(authoring.edgeEligibility(context, proposal)).toEqual({ kind: 'eligible' });
    expect(
      authoring.complete(context, {
        kind: 'connected-resources',
        from: RESOURCE_A,
        to: RESOURCE_C,
      }),
    ).toEqual({ kind: 'completed' });
    expect(authoring.edgeEligibility(context, proposal)).toEqual({
      kind: 'refused',
      refusal: { code: 'edge-already-exists' },
    });
    expect(
      authoring.edgeEligibility(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: OTHER_GRAPH_ID },
        proposal,
      ),
    ).toEqual({ kind: 'eligible' });
  });
  it('writes the Edge into the Graph the Space Resource is showing, not the canvas Active Graph', () => {
    const { session, navigation, authoring } = open(withOther);
    const initialNavigation = navigation.getState();

    expect(
      authoring.complete(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: null },
        {
          kind: 'connected-resources',
          from: RESOURCE_A,
          to: RESOURCE_C,
          graphId: SHOWN_GRAPH_ID,
        },
      ).kind,
    ).toBe('completed');

    expect(navigation.getState()).toEqual(initialNavigation);
    expect(mapOf(session.getState().working, OTHER_MAP_ID)?.graphs).toEqual([
      { id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] },
      { id: SHOWN_GRAPH_ID, title: 'Shown Graph', edges: [{ from: RESOURCE_A, to: RESOURCE_C }] },
    ]);
    expect(mapOf(session.getState().working, MAP_ID)).toEqual(mapOf(positionedSnapshot, MAP_ID));
  });

  it('refuses a duplicate on the Graph being shown', () => {
    const { authoring } = open({
      ...withOther,
      document: {
        ...withOther.document,
        maps: [
          ...(positionedSnapshot.document.maps ?? []),
          {
            ...other,
            graphs: [
              { id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] },
              {
                id: SHOWN_GRAPH_ID,
                title: 'Shown Graph',
                edges: [{ from: RESOURCE_A, to: RESOURCE_C }],
              },
            ],
          },
        ],
      },
    });

    expect(
      authoring.complete(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: null },
        {
          kind: 'connected-resources',
          from: RESOURCE_A,
          to: RESOURCE_C,
          graphId: SHOWN_GRAPH_ID,
        },
      ),
    ).toMatchObject({ kind: 'refused', refusal: { code: 'edge-already-exists' } });
  });
});

describe('context commands on an embedded Map', () => {
  it('authors the addressed Map and Graph without switching the target canvas', () => {
    const other = {
      id: OTHER_MAP_ID,
      title: 'Other Map',
      kind: 'positioned' as const,
      positions: { [RESOURCE_A]: { x: 500, y: 600 } },
      graphs: [{ id: OTHER_GRAPH_ID, title: 'Other Graph', edges: [] }],
      activeGraph: OTHER_GRAPH_ID,
    };
    const { session, navigation, authoring } = open({
      ...positionedSnapshot,
      document: {
        ...positionedSnapshot.document,
        maps: [...(positionedSnapshot.document.maps ?? []), other],
      },
    });
    const initialNavigation = navigation.getState();
    expect(
      authoring.complete(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: null },
        {
          kind: 'renamed-map',
          mapId: OTHER_MAP_ID,
          title: 'Renamed context',
        },
      ).kind,
    ).toBe('completed');
    expect(
      authoring.complete(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: null },
        {
          kind: 'renamed-graph',
          graphId: OTHER_GRAPH_ID,
          title: 'Renamed Graph',
        },
      ).kind,
    ).toBe('completed');
    expect(
      authoring.complete(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: null },
        {
          kind: 'recolored-graph',
          graphId: OTHER_GRAPH_ID,
          color: '#f472b6',
        },
      ).kind,
    ).toBe('completed');
    expect(
      authoring.complete(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: null },
        { kind: 'added-graph' },
      ),
    ).toMatchObject({
      kind: 'completed',
      createdGraphId: MINTED,
    });
    expect(
      authoring.complete(
        { kind: 'drawn', mapId: OTHER_MAP_ID, graphId: null },
        {
          kind: 'renamed-graph',
          graphId: GRAPH_ID,
          title: 'Wrong owner',
        },
      ),
    ).toMatchObject({ kind: 'refused', refusal: { code: 'graph-not-owned' } });
    const working = session.getState().working;
    expect(mapOf(working, OTHER_MAP_ID)).toMatchObject({
      title: 'Renamed context',
      positions: other.positions,
      graphs: [{ id: OTHER_GRAPH_ID, title: 'Renamed Graph', color: '#f472b6' }, { id: MINTED }],
    });
    expect(mapOf(working, MAP_ID)).toEqual(mapOf(positionedSnapshot, MAP_ID));
    expect(working.document.defaultMap).toBe(MAP_ID);
    expect(navigation.getState()).toEqual(initialNavigation);
  });
});

/**
 * SR-68. Both hosts refuse a commit holding a lone UTF-16 surrogate (ST-77),
 * and #822 also refuses NUL. The Edit that writes a title refuses both under one code.
 */
describe('A title holding a lone surrogate or NUL', () => {
  /** A high surrogate with no low one after it. */
  const LONE_HIGH = 'Plan \ud83d';
  /** A low surrogate with no high one before it. */
  const LONE_LOW = '\ude00 Plan';
  const WITH_NUL = 'Plan\u0000draft';
  /** The pair that spells U+1F600, which is one character. */
  const PAIRED = 'Plan \ud83d\ude00';
  const MALFORMED = { kind: 'refused', refusal: { code: 'title-malformed' } };

  it('is refused as a Resource Title, and a pair is stored', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;
    const titled = (title: string) =>
      authoring.complete(CANVAS, {
        kind: 'edited-resource',
        resourceId: RESOURCE_A,
        document: { title, kind: 'markdown', content: { url: textAsset('A') } },
      });

    expect(titled(LONE_HIGH)).toEqual(MALFORMED);
    expect(titled(LONE_LOW)).toEqual(MALFORMED);
    expect(titled(WITH_NUL)).toEqual(MALFORMED);
    expect(session.getState().working).toBe(before);
    expect(titled(PAIRED)).toEqual({ kind: 'completed' });
    expect(session.getState().working.resources[0]?.document.title).toBe('Plan \u{1f600}');
  });

  it('is refused as a Space title, and a pair is stored', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;
    const titled = (title: string) => authoring.complete(CANVAS, { kind: 'renamed-space', title });

    expect(titled(LONE_HIGH)).toEqual(MALFORMED);
    expect(titled(LONE_LOW)).toEqual(MALFORMED);
    expect(titled(WITH_NUL)).toEqual(MALFORMED);
    expect(session.getState().working).toBe(before);
    expect(titled(PAIRED)).toEqual({ kind: 'completed' });
    expect(session.getState().working.document.title).toBe('Plan \u{1f600}');
  });

  it('is refused as a Map title, and a pair is stored', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;
    const titled = (title: string) =>
      authoring.complete(CANVAS, { kind: 'renamed-map', mapId: MAP_ID, title });

    expect(titled(LONE_HIGH)).toEqual(MALFORMED);
    expect(titled(LONE_LOW)).toEqual(MALFORMED);
    expect(titled(WITH_NUL)).toEqual(MALFORMED);
    expect(session.getState().working).toBe(before);
    expect(titled(PAIRED)).toEqual({ kind: 'completed' });
    expect(mapOf(session.getState().working, MAP_ID)?.title).toBe('Plan \u{1f600}');
  });

  it('is refused as a Graph title, and a pair is stored', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;
    const titled = (title: string) =>
      authoring.complete(CANVAS, { kind: 'renamed-graph', graphId: GRAPH_ID, title });

    expect(titled(LONE_HIGH)).toEqual(MALFORMED);
    expect(titled(LONE_LOW)).toEqual(MALFORMED);
    expect(titled(WITH_NUL)).toEqual(MALFORMED);
    expect(session.getState().working).toBe(before);
    expect(titled(PAIRED)).toEqual({ kind: 'completed' });
    expect(graphsOf(session.getState().working)[0]?.title).toBe('Plan \u{1f600}');
  });

  it('is refused as an Edge Title, and a pair is stored', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;
    const edge = { from: RESOURCE_A, to: RESOURCE_B };
    const titled = (title: string) =>
      authoring.complete(CANVAS, { kind: 'titled-edge', graphId: GRAPH_ID, edge, title });

    expect(titled(LONE_HIGH)).toEqual(MALFORMED);
    expect(titled(LONE_LOW)).toEqual(MALFORMED);
    expect(titled(WITH_NUL)).toEqual(MALFORMED);
    expect(session.getState().working).toBe(before);
    expect(titled(PAIRED)).toEqual({ kind: 'completed' });
    expect(graphsOf(session.getState().working)[0]?.edges).toEqual([
      { ...edge, title: 'Plan \u{1f600}' },
    ]);
  });

  it('is refused as the Title of a created Resource, and a pair is stored', () => {
    const { authoring, session } = openPositioned();
    const before = session.getState().working;
    const titled = (title: string) =>
      authoring.complete(CANVAS, {
        kind: 'created-resources',
        items: [{ kind: 'markdown', title, content: { url: textAsset('New') } }],
        anchor: CENTRE,
        placement: 'avoidingOverlap',
      });

    expect(titled(LONE_HIGH)).toEqual(MALFORMED);
    expect(titled(LONE_LOW)).toEqual(MALFORMED);
    expect(titled(WITH_NUL)).toEqual(MALFORMED);
    expect(session.getState().working).toBe(before);
    expect(titled(PAIRED)).toMatchObject({ kind: 'completed' });
    expect(session.getState().working.resources.at(-1)?.document.title).toBe('Plan \u{1f600}');
  });

  /** The check reads only the title being written, so ordinary titles are untouched by it. */
  it('leaves a session holding no such title to complete and save every title Edit', async () => {
    const { authoring, session } = openPositioned();
    const edge = { from: RESOURCE_A, to: RESOURCE_B };

    expect(
      authoring.complete(CANVAS, {
        kind: 'edited-resource',
        resourceId: RESOURCE_A,
        document: { title: 'Résumé', kind: 'markdown', content: { url: textAsset('A') } },
      }),
    ).toEqual({ kind: 'completed' });
    expect(authoring.complete(CANVAS, { kind: 'renamed-space', title: '計画' })).toEqual({
      kind: 'completed',
    });
    expect(
      authoring.complete(CANVAS, { kind: 'renamed-map', mapId: MAP_ID, title: 'Workshop' }),
    ).toEqual({ kind: 'completed' });
    expect(
      authoring.complete(CANVAS, { kind: 'renamed-graph', graphId: GRAPH_ID, title: 'Deep dive' }),
    ).toEqual({ kind: 'completed' });
    expect(
      authoring.complete(CANVAS, { kind: 'titled-edge', graphId: GRAPH_ID, edge, title: 'then' }),
    ).toEqual({ kind: 'completed' });

    const { working } = session.getState();
    expect(working.resources[0]?.document.title).toBe('Résumé');
    expect(working.document.title).toBe('計画');
    expect(mapOf(working, MAP_ID)?.title).toBe('Workshop');
    expect(graphsOf(working)[0]?.title).toBe('Deep dive');
    expect(graphsOf(working)[0]?.edges).toEqual([{ ...edge, title: 'then' }]);
    await vi.waitFor(() => expect(session.getState().persistence.kind).toBe('settled'));
    // Saved, not only accepted: the store acknowledged a revision past the loaded one.
    expect(session.getState().acknowledgedRevision).toBeGreaterThan(0n);
    expect(session.getState().working).toBe(working);
  });
});
