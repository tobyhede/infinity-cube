import { describe, expect, it, vi } from 'vitest';
import {
  newUuid,
  uuidSchema,
  type GraphId,
  type MapId,
  type ResourceDocument,
  type SpaceSnapshot,
} from '@project/core';
import { contentOf } from '@project/plugins/testing';
import { MemorySpaceBackend, MemorySpaceBackendTestControl } from '@project/persistence';
import type {
  CommandOutcomes,
  MapCompletionClaim,
  MapCreateContinuation,
} from '../src/command-outcomes';
import { renameDraftAnswer } from '../src/authoring-commands';
import {
  embeddedMapAuthoringCommands,
  topLevelMapAuthoringCommands,
  type MapAuthoringCommands,
} from '../src/map-authoring-commands';
import { createOpenSpaces, type OpenSpace } from '../src/open-spaces';
import { recordingHistory } from './browser-history';
import { CANVAS } from '../src/space-authoring';
import { refusingFullscreen } from './fullscreen';
import { unlinkedPresentations } from './presentations';

/** Where these tests' Map creations continue; what it names is not under test here. */
const CONTINUE_IN_NAME: MapCreateContinuation = {
  continueAt: () => ({
    target: { kind: 'control', name: 'map-name' },
    select: false,
    then: 'rename',
  }),
};

const id = (suffix: string) =>
  uuidSchema.parse(`00000000-0000-4000-8000-${suffix.padStart(12, '0')}`);
const META = id('1');
const TARGET = id('2');
const RESOURCE = id('3');
const META_MAP = id('4');
const FIRST_MAP = id('5');
const SECOND_MAP = id('6');
const META_GRAPH = id('7');
const FIRST_GRAPH = id('8');
const SECOND_GRAPH = id('9');

const document = {
  kind: 'space',
  title: 'Target',
  content: { spaceId: TARGET, map: SECOND_MAP, graph: SECOND_GRAPH },
} satisfies ResourceDocument;
const meta: SpaceSnapshot = {
  id: META,
  document: {
    version: 1,
    title: 'Meta',
    defaultMap: META_MAP,
    maps: [
      {
        id: META_MAP,
        title: 'Meta Map',
        kind: 'positioned',
        positions: { [RESOURCE]: { x: 0, y: 0 } },
        graphs: [{ id: META_GRAPH, title: 'Meta Graph', edges: [] }],
      },
    ],
  },
  resources: [{ id: RESOURCE, document }],
};
const target: SpaceSnapshot = {
  id: TARGET,
  document: {
    version: 1,
    title: 'Target',
    defaultMap: FIRST_MAP,
    maps: [
      {
        id: FIRST_MAP,
        title: 'First',
        kind: 'positioned',
        positions: {},
        graphs: [{ id: FIRST_GRAPH, title: 'First Graph', edges: [] }],
      },
      {
        id: SECOND_MAP,
        title: 'Second',
        kind: 'positioned',
        positions: {},
        graphs: [{ id: SECOND_GRAPH, title: 'Second Graph', edges: [] }],
      },
    ],
  },
  resources: [],
};

const openSpaces = (control?: MemorySpaceBackendTestControl) =>
  createOpenSpaces({
    fullscreen: refusingFullscreen,
    presentations: unlinkedPresentations,
    backend: new MemorySpaceBackend(
      META,
      [meta, target].map((snapshot) => ({ snapshot, revision: 0n, exportedRevision: null })),
      control,
    ),
    metaSpaceId: META,
    metaSpaceTitle: meta.document.title,
    newId: newUuid,
    history: recordingHistory(),
  });

const PERSISTENCE_UNSETTLED = 'The change could not be saved. Check the Space persistence status.';

/**
 * The Space Resource selection write an embedded rail makes: an Edit on the
 * containing Space naming the Map and Graph the Resource now shows.
 */
const selectOn =
  (source: OpenSpace) =>
  (mapId: MapId, graphId: GraphId): string | null => {
    const result = source.app.authoring.complete(CANVAS, {
      kind: 'edited-resource',
      resourceId: RESOURCE,
      document: { ...document, content: { ...document.content, map: mapId, graph: graphId } },
    });
    return result.kind === 'refused' ? result.refusal.code : null;
  };

const storedSelection = (source: OpenSpace) => {
  const stored = source.session.getState().working.resources[0]?.document;
  const content = stored === undefined ? undefined : contentOf(stored, 'space');
  return content === undefined ? undefined : { map: content.map, graph: content.graph };
};

/** One context, as far as the contract needs to drive it. */
interface ContractContext {
  /** The Space whose Map the context authors. */
  readonly authored: OpenSpace;
  /** Where the surface drawing this context reports. */
  readonly outcomes: CommandOutcomes;
  /** The Map the surface addresses. */
  readonly mapId: MapId;
  /** Whether the surface's Map completions move the Map `outcomes` reads. */
  readonly claim: MapCompletionClaim;
  readonly commands: MapAuthoringCommands;
  readonly withdraw: () => void;
  readonly spaces: ReturnType<typeof openSpaces>;
  /** The backend's commit control, to fail a save. */
  readonly control: MemorySpaceBackendTestControl;
}

const titleOf = (space: OpenSpace, mapId: MapId): string | undefined =>
  space.app.currentSpace().lookup.map(mapId)?.map.title;

const publicationsOf = (space: OpenSpace) => {
  let count = 0;
  space.app.authoring.subscribe(() => {
    count += 1;
  });
  return { count: () => count };
};

const deleteMapOf = (space: OpenSpace, mapId: MapId) =>
  space.spaceResources.deleteMap({ targetSpaceId: TARGET, mapId, preferredMapId: null });

const contexts: readonly {
  readonly name: string;
  readonly setup: () => Promise<ContractContext>;
}[] = [
  {
    name: 'the top-level Space',
    setup: async () => {
      const control = new MemorySpaceBackendTestControl();
      const spaces = openSpaces(control);
      const authored = await spaces.open(TARGET);
      let available = true;
      return {
        authored,
        outcomes: authored.app.commandOutcomes,
        mapId: FIRST_MAP,
        claim: { completionMovesMap: true },
        commands: topLevelMapAuthoringCommands(authored, {
          rename: () => available,
          create: () => available,
          delete: () => available,
        }),
        withdraw: () => {
          available = false;
        },
        spaces,
        control,
      };
    },
  },
  {
    name: 'an embedded Space Resource',
    setup: async () => {
      const control = new MemorySpaceBackendTestControl();
      const spaces = openSpaces(control);
      const source = await spaces.open(META);
      const { entry: authored } = await spaces.hold(TARGET);
      let available = true;
      return {
        spaces,
        control,
        authored,
        outcomes: source.app.commandOutcomes,
        mapId: SECOND_MAP,
        claim: { completionMovesMap: false },
        commands: embeddedMapAuthoringCommands({
          target: authored,
          spaces,
          containingSpaceId: META,
          select: selectOn(source),
          available: () => available,
        }),
        withdraw: () => {
          available = false;
        },
      };
    },
  },
];

describe.each(contexts)('Map rename through $name', ({ setup }) => {
  it('completes the rename', async () => {
    const { authored, mapId, commands } = await setup();
    const rename = commands.map(mapId).rename;
    expect(rename.available).toBe(true);
    expect(rename.invoke('Renamed')).toEqual({ kind: 'completed' });
    expect(titleOf(authored, mapId)).toBe('Renamed');
  });

  it('answers a rename to the stored title as unchanged', async () => {
    const { authored, mapId, commands } = await setup();
    const stored = titleOf(authored, mapId) ?? '';
    expect(commands.map(mapId).rename.invoke(stored)).toEqual({ kind: 'unchanged' });
  });

  it('answers a refusal with the complete Map report', async () => {
    const { authored, mapId, commands } = await setup();
    const before = titleOf(authored, mapId);
    expect(commands.map(mapId).rename.invoke('  ')).toEqual({
      kind: 'refused',
      report: { title: 'Map unchanged', message: 'A Map title is required.' },
    });
    expect(titleOf(authored, mapId)).toBe(before);
  });

  it('answers a stale invocation as unavailable without authoring anything', async () => {
    const { authored, mapId, commands, withdraw } = await setup();
    const rename = commands.map(mapId).rename;
    const working = authored.session.getState().working;
    const publications = publicationsOf(authored);
    withdraw();
    expect(rename.invoke('Renamed')).toEqual({ kind: 'unavailable' });
    expect(publications.count()).toBe(0);
    expect(authored.session.getState().working).toBe(working);
    expect(commands.map(mapId).rename.available).toBe(false);
  });

  it('answers a rename of a Map that has gone as unavailable', async () => {
    const { authored, mapId, commands } = await setup();
    const rename = commands.map(mapId).rename;
    expect((await deleteMapOf(authored, mapId)).kind).toBe('completed');
    const publications = publicationsOf(authored);
    expect(rename.invoke('Renamed')).toEqual({ kind: 'unavailable' });
    expect(publications.count()).toBe(0);
    expect(commands.map(mapId).rename.available).toBe(false);
  });

  it('leaves the refused report for command outcomes to hold, and nothing for unavailable', async () => {
    const { mapId, commands, outcomes, withdraw } = await setup();
    const refused = outcomes.run('map-manage', () => commands.map(mapId).rename.invoke(''));
    expect(renameDraftAnswer(refused)).toBe('A Map title is required.');
    expect(outcomes.getState().notices.get('map-manage')).toEqual({
      title: 'Map unchanged',
      message: 'A Map title is required.',
    });
    outcomes.dismiss('map-manage');
    expect(outcomes.getState().notices.has('map-manage')).toBe(false);

    withdraw();
    const stale = outcomes.run('map-manage', () => commands.map(mapId).rename.invoke(''));
    expect(stale).toEqual({ kind: 'unavailable' });
    expect(renameDraftAnswer(stale)).toBeNull();
    expect(outcomes.getState().notices.has('map-manage')).toBe(false);
  });
});

describe('what each context addresses', () => {
  it('does not rename a Map the top-level canvas has moved off', async () => {
    const spaces = openSpaces();
    const authored = await spaces.open(TARGET);
    const commands = topLevelMapAuthoringCommands(authored, {
      rename: () => true,
      create: () => true,
      delete: () => true,
    });
    expect(commands.map(SECOND_MAP).rename.available).toBe(false);
    expect(commands.map(SECOND_MAP).rename.invoke('Renamed')).toEqual({ kind: 'unavailable' });
    expect(titleOf(authored, SECOND_MAP)).toBe('Second');
  });

  it('renames any Map of an embedded target without moving its canvas', async () => {
    const spaces = openSpaces();
    const source = await spaces.open(META);
    const { entry: authored } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    expect(commands.map(SECOND_MAP).rename.invoke('Renamed')).toEqual({ kind: 'completed' });
    expect(titleOf(authored, SECOND_MAP)).toBe('Renamed');
    expect(authored.app.navigation.getState().selectedMapId).toBe(FIRST_MAP);
  });

  it('does not rename through an embedded target that is no longer drawn', async () => {
    const spaces = openSpaces();
    const source = await spaces.open(META);
    const { entry: authored, release } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    const rename = commands.map(SECOND_MAP).rename;
    await release();
    expect(spaces.entry(TARGET)).toBeUndefined();
    expect(rename.invoke('Renamed')).toEqual({ kind: 'unavailable' });
  });
});

const mapsOf = (space: OpenSpace): readonly MapId[] =>
  space.app.currentSpace().maps.map((m) => m.id);

describe.each(contexts)('Map creation through $name', ({ setup }) => {
  it('creates one empty Map and answers its Map and Active Graph', async () => {
    const { authored, commands } = await setup();
    const before = mapsOf(authored);
    expect(commands.create.available).toBe(true);
    const outcome = await commands.create.invoke();
    if (outcome.kind !== 'completed') throw new Error(`Map creation answered ${outcome.kind}`);
    expect(mapsOf(authored)).toEqual([...before, outcome.mapId]);
    const created = authored.app.currentSpace().lookup.map(outcome.mapId)?.map;
    expect(created?.positions).toEqual({});
    expect(created?.graphs.map((graph) => graph.id)).toEqual([outcome.graphId]);
    expect(created?.activeGraph).toBe(outcome.graphId);
  });

  it('answers a stale invocation as unavailable without authoring anything', async () => {
    const { authored, commands, outcomes, withdraw, claim } = await setup();
    const create = commands.create;
    const working = authored.session.getState().working;
    const publications = publicationsOf(authored);
    withdraw();
    expect(
      await outcomes.run('map-create', () => create.invoke(), { ...CONTINUE_IN_NAME, ...claim }),
    ).toEqual({
      kind: 'unavailable',
    });
    expect(publications.count()).toBe(0);
    expect(authored.session.getState().working).toBe(working);
    expect(commands.create.available).toBe(false);
    expect(outcomes.getState().notices.has('map-create')).toBe(false);
  });

  it('answers a refused creation with the complete Map report, which command outcomes holds', async () => {
    const { authored, commands, outcomes, claim } = await setup();
    const before = mapsOf(authored);
    vi.spyOn(authored.app.authoring, 'complete').mockReturnValueOnce({
      kind: 'refused',
      refusal: { code: 'map-not-found' },
    });
    const report = {
      title: 'Map not created',
      message: 'This Map is no longer part of the Space.',
    };
    expect(
      await outcomes.run('map-create', () => commands.create.invoke(), {
        ...CONTINUE_IN_NAME,
        ...claim,
      }),
    ).toEqual({
      kind: 'refused',
      report,
    });
    expect(mapsOf(authored)).toEqual(before);
    expect(outcomes.getState().notices.get('map-create')).toEqual(report);
    outcomes.dismiss('map-create');
    expect(outcomes.getState().notices.has('map-create')).toBe(false);
  });

  it('answers an unchanged creation as unchanged', async () => {
    const { authored, commands } = await setup();
    vi.spyOn(authored.app.authoring, 'complete').mockReturnValueOnce({ kind: 'unchanged' });
    expect(await commands.create.invoke()).toEqual({ kind: 'unchanged' });
  });

  it('breaks rather than answering when a queued creation leaves no identities to recover', async () => {
    const { authored, commands } = await setup();
    vi.spyOn(authored.app.authoring, 'complete').mockReturnValueOnce({ kind: 'queued' });
    await expect(commands.create.invoke()).rejects.toThrow(/queued/);
  });
});

describe('what each context creates in', () => {
  it('selects the created Map on the top-level canvas', async () => {
    const spaces = openSpaces();
    const authored = await spaces.open(TARGET);
    const commands = topLevelMapAuthoringCommands(authored, {
      rename: () => true,
      create: () => true,
      delete: () => true,
    });
    const outcome = await commands.create.invoke();
    if (outcome.kind !== 'completed') throw new Error(`Map creation answered ${outcome.kind}`);
    expect(authored.app.navigation.getState()).toMatchObject({
      selectedMapId: outcome.mapId,
      activeGraphId: outcome.graphId,
    });
  });

  it('creates nothing when only rename is available at the top level', async () => {
    const spaces = openSpaces();
    const authored = await spaces.open(TARGET);
    const commands = topLevelMapAuthoringCommands(authored, {
      rename: () => true,
      create: () => false,
      delete: () => true,
    });
    expect(commands.create.available).toBe(false);
    expect(commands.map(FIRST_MAP).rename.available).toBe(true);
    expect(await commands.create.invoke()).toEqual({ kind: 'unavailable' });
    expect(mapsOf(authored)).toEqual([FIRST_MAP, SECOND_MAP]);
  });

  it('points the embedding Space Resource at the created Map once both Spaces have saved', async () => {
    const control = new MemorySpaceBackendTestControl();
    const spaces = openSpaces(control);
    const source = await spaces.open(META);
    const { entry: authored } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    const release = control.deferNextCommit();
    const creating = commands.create.invoke();
    try {
      // The target's commit is held: the Resource must not name a Map that
      // has not been stored.
      await vi.waitFor(() => expect(control.requests).toHaveLength(1));
      expect(storedSelection(source)).toEqual({ map: SECOND_MAP, graph: SECOND_GRAPH });
    } finally {
      release();
    }
    const outcome = await creating;
    if (outcome.kind !== 'completed') throw new Error(`Map creation answered ${outcome.kind}`);
    expect(storedSelection(source)).toEqual({ map: outcome.mapId, graph: outcome.graphId });
    expect(await spaces.waitForPersistence(META)).toBe(true);
    // The containing canvas stays on its own Map.
    expect(source.app.navigation.getState().selectedMapId).toBe(META_MAP);
  });

  it('creates nothing while the containing Space has not saved, and reports a Map not created', async () => {
    const control = new MemorySpaceBackendTestControl();
    const spaces = openSpaces(control);
    const source = await spaces.open(META);
    const { entry: authored } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    control.throwNext(new Error('offline'));
    expect(
      source.app.authoring.complete(CANVAS, {
        kind: 'renamed-map',
        mapId: META_MAP,
        title: 'Renamed',
      }).kind,
    ).toBe('completed');
    const before = mapsOf(authored);
    expect(await commands.create.invoke()).toEqual({
      kind: 'refused',
      report: { title: 'Map not created', message: PERSISTENCE_UNSETTLED },
    });
    expect(mapsOf(authored)).toEqual(before);
  });

  it('reports a target that did not save as a Map not saved, and leaves the Resource alone', async () => {
    const control = new MemorySpaceBackendTestControl();
    const spaces = openSpaces(control);
    const source = await spaces.open(META);
    const { entry: authored } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    control.throwNext(new Error('offline'));
    expect(await commands.create.invoke()).toEqual({
      kind: 'refused',
      report: { title: 'Map not saved', message: PERSISTENCE_UNSETTLED },
    });
    expect(storedSelection(source)).toEqual({ map: SECOND_MAP, graph: SECOND_GRAPH });
  });

  it('reports a refused selection write as a Map created but not selected', async () => {
    const spaces = openSpaces();
    await spaces.open(META);
    const { entry: authored } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: () => 'The selection is invalid.',
      available: () => true,
    });
    const before = mapsOf(authored);
    expect(await commands.create.invoke()).toEqual({
      kind: 'refused',
      report: { title: 'Map not selected', message: 'The selection is invalid.' },
    });
    expect(mapsOf(authored)).toHaveLength(before.length + 1);
  });

  it('says a containing save that breaks after the Map is made as not selected, never not created', async () => {
    const spaces = openSpaces();
    const source = await spaces.open(META);
    const { entry: authored } = await spaces.hold(TARGET);
    let asked = 0;
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces: {
        entry: (each) => spaces.entry(each),
        // The first wait is before the Edit; the second is after the Map is made.
        waitForPersistence: (...each) => {
          if (each.includes(META) && ++asked === 2)
            return Promise.reject(new Error('the save broke'));
          return spaces.waitForPersistence(...each);
        },
      },
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    const before = mapsOf(authored);
    const outcome = await source.app.commandOutcomes.run(
      'map-create',
      () => commands.create.invoke(),
      {
        ...CONTINUE_IN_NAME,
        completionMovesMap: false,
      },
    );
    expect(outcome).toEqual({ kind: 'broke' });
    expect(mapsOf(authored)).toHaveLength(before.length + 1);
    expect(source.app.commandOutcomes.getState().notices.get('map-create')).toEqual({
      title: 'Map not selected',
      message: 'the save broke',
    });
  });

  it('creates nothing in an embedded target released while its Spaces were saving', async () => {
    const spaces = openSpaces();
    const source = await spaces.open(META);
    const { entry: authored, release } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    const before = authored.session.getState().working;
    const creating = commands.create.invoke();
    await release();
    expect(await creating).toEqual({ kind: 'unavailable' });
    expect(authored.session.getState().working).toBe(before);
  });
});

/** Where the Space Resource in the containing Space points, as its Space now holds it. */
const referringSelection = async (spaces: ReturnType<typeof openSpaces>) =>
  storedSelection(await spaces.open(META));

/**
 * Deletion addresses the Map the Space Resource selects, shown on the
 * authored canvas: the top level only deletes the Map it shows, and the
 * embedded context deletes any Map of its target.
 */
const showSecond = (authored: OpenSpace): MapId => {
  authored.app.navigation.selectMap(SECOND_MAP);
  return SECOND_MAP;
};

describe.each(contexts)('Map deletion through $name', ({ setup }) => {
  it('deletes the Map, repoints every Space Resource that selected it and continues on the survivor', async () => {
    const { authored, commands, spaces } = await setup();
    const mapId = showSecond(authored);
    const remove = commands.map(mapId).delete;
    expect(remove.available).toBe(true);
    expect(await remove.invoke()).toEqual({
      kind: 'completed',
      mapId: FIRST_MAP,
      graphId: FIRST_GRAPH,
    });
    expect(mapsOf(authored)).toEqual([FIRST_MAP]);
    expect(authored.app.navigation.getState()).toMatchObject({
      selectedMapId: FIRST_MAP,
      activeGraphId: FIRST_GRAPH,
    });
    expect(await referringSelection(spaces)).toEqual({ map: FIRST_MAP, graph: FIRST_GRAPH });
  });

  it('continues on the Space’s opening Map, where the Resources that selected the deleted Map go too', async () => {
    const { authored, commands, spaces } = await setup();
    // `created-map` makes the new Map the Space's opening Map.
    expect(authored.app.authoring.complete(CANVAS, { kind: 'created-map' }).kind).toBe('completed');
    const opening = authored.app.currentSpace().defaultMap;
    const mapId = showSecond(authored);
    const outcome = await commands.map(mapId).delete.invoke();
    if (outcome.kind !== 'completed') throw new Error(`Map deletion answered ${outcome.kind}`);
    expect(outcome.mapId).toBe(opening);
    expect(authored.app.navigation.getState().selectedMapId).toBe(opening);
    expect(await referringSelection(spaces)).toEqual({
      map: outcome.mapId,
      graph: outcome.graphId,
    });
  });

  it('leaves a canvas the author moved while the Map was being deleted where the author put it', async () => {
    const { authored, commands } = await setup();
    expect(authored.app.authoring.complete(CANVAS, { kind: 'created-map' }).kind).toBe('completed');
    const opening = authored.app.currentSpace().defaultMap;
    const mapId = showSecond(authored);
    // The lifecycle Edit is held at its start, so the author's choice lands
    // after the deletion was pressed and before it completes.
    const { deleteMap } = authored.spaceResources;
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(authored.spaceResources, 'deleteMap').mockImplementationOnce(async (input) => {
      await held;
      return deleteMap(input);
    });
    const deleting = commands.map(mapId).delete.invoke();
    await vi.waitFor(() => expect(authored.spaceResources.deleteMap).toHaveBeenCalled());
    authored.app.navigation.selectMap(FIRST_MAP);
    release();
    const outcome = await deleting;
    if (outcome.kind !== 'completed') throw new Error(`Map deletion answered ${outcome.kind}`);
    expect(outcome.mapId).toBe(opening);
    expect(authored.app.navigation.getState().selectedMapId).toBe(FIRST_MAP);
  });

  it('answers a stale invocation as unavailable without deleting anything', async () => {
    const { authored, commands, outcomes, withdraw, claim } = await setup();
    const remove = commands.map(showSecond(authored)).delete;
    withdraw();
    expect(await outcomes.run('map-delete', () => remove.invoke(), claim)).toEqual({
      kind: 'unavailable',
    });
    expect(mapsOf(authored)).toEqual([FIRST_MAP, SECOND_MAP]);
    expect(commands.map(SECOND_MAP).delete.available).toBe(false);
    expect(outcomes.getState().notices.has('map-delete')).toBe(false);
  });

  it('withholds the last Map, and rechecks that when invoked', async () => {
    const { authored, commands } = await setup();
    const remove = commands.map(showSecond(authored)).delete;
    expect(remove.available).toBe(true);
    expect((await deleteMapOf(authored, FIRST_MAP)).kind).toBe('completed');
    expect(commands.map(SECOND_MAP).delete.available).toBe(false);
    expect(await remove.invoke()).toEqual({ kind: 'unavailable' });
    expect(mapsOf(authored)).toEqual([SECOND_MAP]);
  });

  it('answers a Map that has gone as unavailable', async () => {
    const { authored, commands } = await setup();
    const remove = commands.map(showSecond(authored)).delete;
    expect((await deleteMapOf(authored, SECOND_MAP)).kind).toBe('completed');
    const deleteMap = vi.spyOn(authored.spaceResources, 'deleteMap');
    expect(await remove.invoke()).toEqual({ kind: 'unavailable' });
    expect(deleteMap).not.toHaveBeenCalled();
    expect(commands.map(SECOND_MAP).delete.available).toBe(false);
  });

  it('deletes nothing while the target has not saved, and reports a Map not deleted', async () => {
    const { authored, commands, control, spaces, outcomes, claim } = await setup();
    const mapId = showSecond(authored);
    control.throwNext(new Error('offline'));
    expect(
      authored.app.authoring.complete(CANVAS, { kind: 'renamed-map', mapId, title: 'Renamed' })
        .kind,
    ).toBe('completed');
    expect(await spaces.waitForPersistence(TARGET)).toBe(false);
    const outcome = await outcomes.run(
      'map-delete',
      () => commands.map(mapId).delete.invoke(),
      claim,
    );
    if (outcome.kind !== 'refused') throw new Error(`Map deletion answered ${outcome.kind}`);
    expect(outcome.report.title).toBe('Map not deleted');
    expect(outcomes.getState().notices.get('map-delete')).toEqual(outcome.report);
    expect(mapsOf(authored)).toEqual([FIRST_MAP, SECOND_MAP]);
  });

  it('answers a refused deletion with the complete Map report, which command outcomes holds', async () => {
    const { authored, commands, outcomes, claim } = await setup();
    const mapId = showSecond(authored);
    vi.spyOn(authored.spaceResources, 'deleteMap').mockResolvedValueOnce({
      kind: 'refused',
      refusal: { code: 'map-not-found', mapId },
    });
    const report = {
      title: 'Map not deleted',
      message: 'This Map is no longer part of the Space.',
    };
    expect(
      await outcomes.run('map-delete', () => commands.map(mapId).delete.invoke(), claim),
    ).toEqual({
      kind: 'refused',
      report,
    });
    // A refusal moves nothing, so the settlement is not dropped as stale.
    expect(authored.app.navigation.getState().selectedMapId).toBe(mapId);
    expect(outcomes.getState().notices.get('map-delete')).toEqual(report);
    outcomes.dismiss('map-delete');
    expect(outcomes.getState().notices.has('map-delete')).toBe(false);
  });

  it('answers an unchanged deletion as unchanged, and moves nothing', async () => {
    const { authored, commands } = await setup();
    const mapId = showSecond(authored);
    vi.spyOn(authored.spaceResources, 'deleteMap').mockResolvedValueOnce({ kind: 'unchanged' });
    expect(await commands.map(mapId).delete.invoke()).toEqual({ kind: 'unchanged' });
    expect(authored.app.navigation.getState().selectedMapId).toBe(mapId);
  });
});

describe('what each context deletes', () => {
  it('does not delete a Map the top-level canvas has moved off', async () => {
    const spaces = openSpaces();
    const authored = await spaces.open(TARGET);
    const commands = topLevelMapAuthoringCommands(authored, {
      rename: () => true,
      create: () => true,
      delete: () => true,
    });
    expect(commands.map(SECOND_MAP).delete.available).toBe(false);
    expect(await commands.map(SECOND_MAP).delete.invoke()).toEqual({ kind: 'unavailable' });
    expect(mapsOf(authored)).toEqual([FIRST_MAP, SECOND_MAP]);
  });

  it('withholds deletion alone when only deletion is withdrawn at the top level', async () => {
    const spaces = openSpaces();
    const authored = await spaces.open(TARGET);
    const commands = topLevelMapAuthoringCommands(authored, {
      rename: () => true,
      create: () => true,
      delete: () => false,
    });
    expect(commands.map(FIRST_MAP).rename.available).toBe(true);
    expect(commands.map(FIRST_MAP).delete.available).toBe(false);
    expect(await commands.map(FIRST_MAP).delete.invoke()).toEqual({ kind: 'unavailable' });
  });

  it('deletes a Map an embedded target is not showing without moving its canvas', async () => {
    const spaces = openSpaces();
    const source = await spaces.open(META);
    const { entry: authored } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    expect(authored.app.navigation.getState().selectedMapId).toBe(FIRST_MAP);
    expect(await commands.map(SECOND_MAP).delete.invoke()).toEqual({
      kind: 'completed',
      mapId: FIRST_MAP,
      graphId: FIRST_GRAPH,
    });
    expect(storedSelection(source)).toEqual({ map: FIRST_MAP, graph: FIRST_GRAPH });
    // The containing canvas stays on its own Map.
    expect(source.app.navigation.getState().selectedMapId).toBe(META_MAP);
  });

  it('deletes nothing while the containing Space has not saved', async () => {
    const control = new MemorySpaceBackendTestControl();
    const spaces = openSpaces(control);
    const source = await spaces.open(META);
    const { entry: authored } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    control.throwNext(new Error('offline'));
    expect(
      source.app.authoring.complete(CANVAS, {
        kind: 'renamed-map',
        mapId: META_MAP,
        title: 'Renamed',
      }).kind,
    ).toBe('completed');
    expect(await commands.map(SECOND_MAP).delete.invoke()).toEqual({
      kind: 'refused',
      report: { title: 'Map not deleted', message: PERSISTENCE_UNSETTLED },
    });
    expect(mapsOf(authored)).toEqual([FIRST_MAP, SECOND_MAP]);
  });

  it('deletes nothing in an embedded target released while its Spaces were saving', async () => {
    const spaces = openSpaces();
    const source = await spaces.open(META);
    const { entry: authored, release } = await spaces.hold(TARGET);
    const commands = embeddedMapAuthoringCommands({
      target: authored,
      spaces,
      containingSpaceId: META,
      select: selectOn(source),
      available: () => true,
    });
    const deleteMap = vi.spyOn(authored.spaceResources, 'deleteMap');
    const deleting = commands.map(SECOND_MAP).delete.invoke();
    await release();
    expect(await deleting).toEqual({ kind: 'unavailable' });
    expect(deleteMap).not.toHaveBeenCalled();
  });
});
