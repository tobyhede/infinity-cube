import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, onTestFinished } from 'vitest';
import { EMPTY_ASSET_REF, spaceSnapshotSchema, uuidSchema } from '@project/core';
import { loadSpaceSnapshot, type Space } from '@project/graph';
import { MemorySpaceBackend, openSpaceSession } from '@project/persistence';
import { node } from './render-adapter-fixtures';
import { composeApp } from '../src/compose-app';
import { ArmedDeleteConfirmation, DeleteConfirmation } from '../src/components/DeleteConfirmation';
import { deleteQuestionTitle } from '../src/delete-confirmation';
import {
  createMapSurface,
  mapSurfaceComposition,
  type DrawnSurfaceContext,
} from '../src/map-surface';
import { bindMapRemoval, mapRemovalWords, removeFromMapAsking } from '../src/map-removal';

/**
 * What Remove from Map asks (UI-85, ADR 0153): nothing while no Edge would go,
 * and otherwise a question naming each Resource, the Map and each Graph that
 * loses Edges.
 */

const id = (suffix: string) => uuidSchema.parse(`00000000-0000-4000-8000-${suffix}`);

const SPACE_ID = id('000000000001');
const MAP_ID = id('000000000002');
const OTHER_MAP_ID = id('000000000003');
const STORY = id('000000000004');
const DETOUR = id('000000000005');
const UNTOUCHED = id('000000000006');
const ELSEWHERE = id('000000000007');
const A = id('000000000010');
const B = id('000000000011');
const C = id('000000000012');
const LONE = id('000000000013');

const markdown = (title: string) => ({
  title,
  kind: 'markdown',
  content: { url: EMPTY_ASSET_REF },
});

/**
 * A and B joined in two Graphs of the Map, C joined to B in one, LONE joined to
 * nothing on this Map but joined to A on another Map, whose Graph this removal
 * never reaches.
 */
const snapshot = spaceSnapshotSchema.parse({
  id: SPACE_ID,
  document: {
    version: 1,
    title: 'Space',
    defaultMap: MAP_ID,
    maps: [
      {
        id: MAP_ID,
        title: 'Outline\nDraft two',
        kind: 'positioned',
        positions: {
          [A]: { x: 0, y: 0 },
          [B]: { x: 400, y: 0 },
          [C]: { x: 800, y: 0 },
          [LONE]: { x: 0, y: 400 },
        },
        graphs: [
          { id: STORY, title: 'Story', edges: [{ from: A, to: B }] },
          { id: UNTOUCHED, title: 'Untouched', edges: [] },
          {
            id: DETOUR,
            title: 'Detour',
            edges: [
              { from: B, to: A },
              { from: C, to: B },
            ],
          },
        ],
      },
      {
        id: OTHER_MAP_ID,
        title: 'Elsewhere',
        kind: 'positioned',
        positions: { [A]: { x: 0, y: 0 }, [LONE]: { x: 400, y: 0 } },
        graphs: [{ id: ELSEWHERE, title: 'Elsewhere', edges: [{ from: LONE, to: A }] }],
      },
    ],
  },
  resources: [
    { id: A, document: markdown('Opening\nwith a second line') },
    { id: B, document: markdown('Middle') },
    { id: C, document: markdown('Close') },
    { id: LONE, document: markdown('Aside') },
  ],
});

const space: Space = (() => {
  const loaded = loadSpaceSnapshot(snapshot);
  if (!loaded.ok) throw new Error(loaded.errors.map((error) => error.message).join('\n'));
  return loaded.space;
})();

const mapOf = (mapId = MAP_ID) => {
  const resolved = space.lookup.map(mapId);
  if (resolved === undefined) throw new Error('missing Map');
  return resolved.map;
};

const ask = (resourceIds: readonly (typeof A)[]) => {
  const words = mapRemovalWords(space, mapOf(), resourceIds);
  if (words === null) throw new Error('expected a question');
  return render(
    <DeleteConfirmation
      {...words}
      deleting={false}
      onConfirm={() => undefined}
      onDismiss={() => undefined}
    />,
  );
};

describe('what Remove from Map asks', () => {
  it('asks nothing when no Edge of this Map touches what it removes', () => {
    expect(mapRemovalWords(space, mapOf(), [LONE])).toBeNull();
  });

  it('names the Resource, the Map and each Graph that loses Edges, and answers Remove from Map', async () => {
    ask([A]);

    const question = screen.getByRole('alertdialog', {
      name: 'Remove “Opening…” from “Outline…”?',
    });
    expect(question).toHaveTextContent(
      'Removes “Opening…” from this Map and deletes its Edges in each Graph listed. It stays in the Space.',
    );
    const reach = within(question).getByRole('region', { name: 'Graphs that lose Edges' });
    expect(within(reach).getByText('Outline…')).toBeVisible();
    expect(within(reach).getByText('Story')).toBeVisible();
    expect(within(reach).getByText('Detour')).toBeVisible();
    expect(within(reach).queryByText('Untouched')).toBeNull();
    expect(within(reach).queryByText('Elsewhere')).toBeNull();
    await waitFor(() =>
      expect(within(question).getByRole('button', { name: 'Remove from Map' })).toHaveFocus(),
    );
    expect(within(question).getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  it('asks once for several Resources, naming each of them', () => {
    ask([C, LONE, B]);

    const question = screen.getByRole('alertdialog', {
      name: 'Remove 3 Resources from “Outline…”?',
    });
    expect(question).toHaveTextContent(
      'Removes “Close”, “Aside” and “Middle” from this Map and deletes their Edges in each Graph listed. They stay in the Space.',
    );
    const reach = within(question).getByRole('region', { name: 'Graphs that lose Edges' });
    expect(within(reach).getByText('Story')).toBeVisible();
    expect(within(reach).getByText('Detour')).toBeVisible();
    expect(within(question).getByRole('button', { name: 'Remove from Map' })).toBeVisible();
  });

  it('never quotes the id of a Resource the Space no longer holds', () => {
    const gone = id('000000000099');
    const words = mapRemovalWords(space, mapOf(), [A, gone]);
    if (words === null) throw new Error('expected a question');

    const said = [words.subject.name, words.description, deleteQuestionTitle(words)].join('\n');
    expect(said).not.toContain(gone);
  });

  it('asks about Edges in this Map only', () => {
    expect(mapRemovalWords(space, mapOf(OTHER_MAP_ID), [B])).toBeNull();
    expect(mapRemovalWords(space, mapOf(OTHER_MAP_ID), [LONE])).not.toBeNull();
  });
});

function removalSession() {
  const loaded = { snapshot, revision: 0n, exportedRevision: null };
  const spaceSession = openSpaceSession(MemorySpaceBackend.asMeta(loaded), loaded);
  const app = composeApp({ spaceSession });
  return { spaceSession, app };
}

describe('answering what Remove from Map asked', () => {
  it.each(['canvas', 'first drawing', 'second drawing'])(
    'reads %s selection at invocation and keeps it through confirmation',
    async (drawing) => {
      const { app, spaceSession } = removalSession();
      const drawings = ['first drawing', 'second drawing'].map((occurrence) =>
        mapSurfaceComposition(
          app,
          createMapSurface(app, () => ({
            kind: 'drawn',
            mapId: MAP_ID,
            graphId: STORY,
            policy: 'authoring',
            occurrence,
          })),
          (id) => id,
        ),
      );
      const compositions = [app, ...drawings];
      for (const composition of compositions) {
        const adapter = composition.adapter.getState();
        adapter.syncProjection(
          [A, B, C].map((id) => node(id, 0, 0)),
          [],
        );
        adapter.selectResource(C);
      }
      const target = compositions.find((composition) =>
        drawing === 'canvas' ? composition === app : composition.surface.occurrence() === drawing,
      );
      if (target === undefined) throw new Error('Missing drawing');
      const invoke = target.removeFromMap;
      target.adapter.getState().changeNodes([
        { type: 'select', id: C, selected: false },
        { type: 'select', id: A, selected: true },
        { type: 'select', id: B, selected: true },
      ]);
      invoke(B);
      expect(app.deleteConfirmation.getState().pending?.description).toContain(
        '“Middle” and “Opening…”',
      );
      app.deleteConfirmation.cancel();
      invoke(C);
      expect(app.deleteConfirmation.getState().pending?.subject).toEqual({
        kind: 'removal',
        name: 'Close',
      });
      app.deleteConfirmation.cancel();
      invoke();
      target.adapter.getState().selectResource(C);
      app.deleteConfirmation.confirm();
      await waitFor(() => expect(app.deleteConfirmation.getState().pending).toBeNull());
      expect(
        Object.keys(spaceSession.getState().working.document.maps?.[0]?.positions ?? {}),
      ).toEqual([C, LONE]);
    },
  );

  it.each([
    { occurrence: 'canvas', graphId: UNTOUCHED, replace: false, cancel: false },
    { occurrence: 'canvas', graphId: STORY, replace: false, cancel: false },
    { occurrence: 'canvas', graphId: STORY, replace: true, cancel: true },
    { occurrence: 'drawn Map', graphId: STORY, replace: true, cancel: true },
    { occurrence: 'drawn Map', graphId: UNTOUCHED, replace: false, cancel: false },
  ])(
    'asks again in the $occurrence when an unconfirmed Edge would be lost (replace=$replace, cancel=$cancel)',
    async ({ occurrence, graphId, replace, cancel }) => {
      const { app, spaceSession } = removalSession();
      const target =
        occurrence === 'canvas'
          ? app
          : mapSurfaceComposition(
              app,
              createMapSurface(app, () => ({
                kind: 'drawn',
                mapId: MAP_ID,
                graphId: STORY,
                policy: 'authoring',
                occurrence,
              })),
              (resourceId) => resourceId,
            );
      render(
        <>
          <button onClick={() => target.removeFromMap(A)}>Resource actions</button>
          <ArmedDeleteConfirmation deleteConfirmation={app.deleteConfirmation} />
        </>,
      );
      const opener = screen.getByRole('button', { name: 'Resource actions' });
      opener.focus();
      fireEvent.click(opener);
      const dialog = screen.getByRole('alertdialog');
      const confirm = () =>
        fireEvent.click(within(dialog).getByRole('button', { name: 'Remove from Map' }));
      act(() => {
        if (replace) {
          expect(
            app.surface.authoring.complete({
              kind: 'deleted-edge',
              graphId: STORY,
              edge: { from: A, to: B },
            }).kind,
          ).toBe('completed');
        }
        expect(
          app.surface.authoring.complete({
            kind: 'connected-resources',
            graphId,
            from: A,
            to: C,
          }).kind,
        ).toBe('completed');
      });
      const beforeConfirmation = spaceSession.getState().working;
      confirm();
      await within(dialog).findByText(/^The Edges affected by this removal changed/);
      expect(within(dialog).getByRole('button', { name: 'Remove from Map' })).toHaveFocus();
      expect(spaceSession.getState().working).toBe(beforeConfirmation);
      const graphs = within(dialog).getByRole('region', { name: 'Graphs that lose Edges' });
      if (graphId === UNTOUCHED) expect(within(graphs).getByText('Untouched')).toBeVisible();
      if (cancel) {
        fireEvent.keyDown(dialog, { key: 'Escape' });
        await waitFor(() => expect(opener).toHaveFocus());
        expect(spaceSession.getState().working).toBe(beforeConfirmation);
      } else {
        // jsdom does not synthesize the native button activation from Enter.
        confirm();
        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
        expect(spaceSession.getState().working.document.maps?.[0]?.positions).not.toHaveProperty(A);
      }
    },
  );

  it.each([A, LONE])('asks about an Edge added ahead of a queued removal of %s', async (id) => {
    const { app, spaceSession } = removalSession();
    if (id === A) app.removeFromMap(id);
    const unsubscribe = app.authoring.subscribe(() => {
      unsubscribe();
      expect(
        app.surface.authoring.complete({
          kind: 'connected-resources',
          graphId: STORY,
          from: id,
          to: C,
        }).kind,
      ).toBe('queued');
      if (id === A) app.deleteConfirmation.confirm();
      else app.removeFromMap(id);
    });
    expect(
      app.surface.authoring.complete({
        kind: 'titled-edge',
        graphId: STORY,
        edge: { from: A, to: B },
        title: 'A changed title',
      }).kind,
    ).toBe('completed');
    await waitFor(() =>
      expect(app.deleteConfirmation.getState().pending?.description).toContain(
        'The Edges affected by this removal changed.',
      ),
    );
    expect(spaceSession.getState().working.document.maps?.[0]?.positions).toHaveProperty(id);
    app.deleteConfirmation.confirm();
    await waitFor(() => expect(app.deleteConfirmation.getState().pending).toBeNull());
    expect(spaceSession.getState().working.document.maps?.[0]?.positions).not.toHaveProperty(id);
  });

  it('drops a renewal when its drawing changes Map before asking again', async () => {
    const { app, spaceSession } = removalSession();
    const drawn = (mapId: typeof MAP_ID): DrawnSurfaceContext => ({
      kind: 'drawn',
      mapId,
      graphId: null,
      policy: 'authoring',
      occurrence: SPACE_ID,
    });
    const surface = createMapSurface(app, () => drawn(MAP_ID));
    mapSurfaceComposition(app, surface, (id) => id).removeFromMap(A);
    const unsubscribe = app.authoring.subscribe(() => {
      unsubscribe();
      expect(
        app.surface.authoring.complete({
          kind: 'connected-resources',
          graphId: STORY,
          from: A,
          to: C,
        }).kind,
      ).toBe('queued');
      app.deleteConfirmation.confirm();
    });
    expect(
      app.surface.authoring.complete({
        kind: 'titled-edge',
        graphId: STORY,
        edge: { from: A, to: B },
        title: 'A changed title',
      }).kind,
    ).toBe('completed');
    const before = spaceSession.getState().working;
    surface.update(drawn(OTHER_MAP_ID));
    await waitFor(() => expect(app.deleteConfirmation.getState().pending).toBeNull());
    expect(spaceSession.getState().working).toBe(before);
  });

  it('honors the original answer when the affected Edges shrink and a surviving Edge is retitled', async () => {
    const { app, spaceSession } = removalSession();
    app.removeFromMap(A);
    expect(
      app.surface.authoring.complete({
        kind: 'deleted-edge',
        graphId: DETOUR,
        edge: { from: B, to: A },
      }).kind,
    ).toBe('completed');
    expect(
      app.surface.authoring.complete({
        kind: 'titled-edge',
        graphId: STORY,
        edge: { from: A, to: B },
        title: 'A changed title',
      }).kind,
    ).toBe('completed');
    app.deleteConfirmation.confirm();
    await waitFor(() => expect(app.deleteConfirmation.getState().pending).toBeNull());
    expect(spaceSession.getState().working.document.maps?.[0]?.positions).not.toHaveProperty(A);
  });

  it('removes none of the selection when an open source edit protects one of them', () => {
    const { app, spaceSession } = removalSession();
    const before = spaceSession.getState().working;
    const adapter = app.adapter.getState();
    adapter.syncProjection(
      [A, B].map((resourceId) => node(resourceId, 0, 0)),
      [],
    );
    adapter.changeNodes([A, B].map((id) => ({ type: 'select', id, selected: true })));

    bindMapRemoval({
      surface: app.surface,
      commandOutcomes: app.commandOutcomes,
      deleteConfirmation: app.deleteConfirmation,
      gate: { protectedBy: (ids) => (ids.includes(B) ? 'Middle' : undefined) },
    })(A);

    expect(app.deleteConfirmation.getState().pending).toBeNull();
    expect(spaceSession.getState().working).toBe(before);
  });

  it('commits once per selection, with confirmation only when Edges are lost', async () => {
    const { spaceSession, app } = removalSession();
    const { deleteConfirmation } = app;
    const remove = removeFromMapAsking(app);
    const working = () => spaceSession.getState().working;
    const members = () => Object.keys(working().document.maps?.[0]?.positions ?? {});
    const states = [working()];
    spaceSession.subscribe(() => {
      if (working() !== states.at(-1)) states.push(working());
    });

    remove([A, B]);
    deleteConfirmation.cancel();
    expect(states).toHaveLength(1);
    remove([A, B]);
    expect(deleteConfirmation.getState().pending).not.toBeNull();
    deleteConfirmation.confirm();
    await waitFor(() => expect(deleteConfirmation.getState().pending).toBeNull());
    expect(states).toHaveLength(2);
    expect(members()).toEqual([C, LONE]);
    expect(working().document.maps?.[0]?.graphs.map((graph) => graph.edges)).toEqual([[], [], []]);

    remove([C, LONE]);
    expect(deleteConfirmation.getState().pending).toBeNull();
    expect(members()).toEqual([]);
    expect(states).toHaveLength(3);
    expect(working().document.maps?.[1]).toEqual(snapshot.document.maps?.[1]);
    expect(working().resources).toEqual(snapshot.resources);
  });

  it('refuses before asking about Edges and rechecks a question already armed', async () => {
    const { spaceSession, app } = removalSession();
    const { surface, commandOutcomes, deleteConfirmation, pluginGate } = app;
    const before = spaceSession.getState().working;
    const remove = removeFromMapAsking({
      surface,
      commandOutcomes,
      deleteConfirmation,
      gate: pluginGate,
    });
    remove([B, A]);
    expect(deleteConfirmation.getState().pending).not.toBeNull();
    pluginGate.claim(
      [{ resource: A, mapId: MAP_ID, title: () => 'Opening', key: Symbol() }],
      () => null,
      true,
    );
    deleteConfirmation.confirm();
    await waitFor(() => expect(deleteConfirmation.getState().pending).toBeNull());
    expect(spaceSession.getState().working).toBe(before);
    remove([B, A]);
    expect(deleteConfirmation.getState().pending).toBeNull();
    expect(commandOutcomes.getState().notices.get('resource-remove')?.message).toContain(
      'Close the “Opening” tab first.',
    );
    remove([LONE]);
    expect(spaceSession.getState().working.document.maps?.[0]?.positions).not.toHaveProperty(LONE);
  });

  it('refuses the whole selection when its second Resource has left the Map', async () => {
    const { spaceSession, app } = removalSession();
    const { surface, commandOutcomes, deleteConfirmation } = app;
    const remove = removeFromMapAsking({ surface, commandOutcomes, deleteConfirmation });
    remove([A, C, B]);
    expect(deleteConfirmation.getState().pending).not.toBeNull();
    expect(
      surface.authoring.complete({ kind: 'removed-resource-from-map', resourceIds: [C] }).kind,
    ).toBe('completed');
    const before = spaceSession.getState().working;
    deleteConfirmation.confirm();
    await waitFor(() => expect(deleteConfirmation.getState().pending).toBeNull());

    expect(spaceSession.getState().working).toBe(before);
    expect(commandOutcomes.getState().notices.get('resource-remove')).toEqual({
      title: 'No Resources removed',
      message: 'A selected Resource is no longer in this Map. Nothing was removed.',
    });
    remove([C]);
    expect(commandOutcomes.getState().notices.get('resource-remove')).toEqual({
      title: 'Resource not removed',
      message: 'This Resource is not in this Map.',
    });
    remove([LONE]);
    expect(commandOutcomes.getState().notices.has('resource-remove')).toBe(false);
  });

  it('leaves focus where it is when a removal that asks nothing is refused', () => {
    const { app } = removalSession();
    const canvas = document.createElement('div');
    canvas.className = 'react-flow';
    canvas.tabIndex = -1;
    document.body.append(canvas);
    onTestFinished(() => {
      canvas.remove();
    });
    const remove = removeFromMapAsking(app);
    remove([LONE]);
    expect(canvas).toHaveFocus();
    canvas.blur();

    remove([LONE]);

    expect(app.commandOutcomes.getState().notices.has('resource-remove')).toBe(true);
    expect(document.body).toHaveFocus();
  });

  it('returns the caret to the canvas when a refused answer finds the Resource gone but still drawn', async () => {
    const { app } = removalSession();
    const canvas = document.createElement('div');
    canvas.className = 'react-flow';
    canvas.tabIndex = -1;
    const drawnNode = document.createElement('div');
    drawnNode.className = 'react-flow__node';
    drawnNode.dataset['id'] = A;
    drawnNode.tabIndex = 0;
    canvas.append(drawnNode);
    document.body.append(canvas);
    onTestFinished(() => {
      canvas.remove();
    });
    drawnNode.focus();
    removeFromMapAsking(app)([A]);
    expect(
      app.surface.authoring.complete({ kind: 'removed-resource-from-map', resourceIds: [A] }).kind,
    ).toBe('completed');

    app.deleteConfirmation.confirm();
    await waitFor(() => expect(app.deleteConfirmation.getState().pending).toBeNull());
    expect(app.commandOutcomes.getState().notices.has('resource-remove')).toBe(true);
    expect(drawnNode).toHaveFocus();
    drawnNode.remove();

    await waitFor(() => expect(canvas).toHaveFocus());
  });

  /**
   * The question names the Map its drawing showed when it was asked. A drawn
   * Map follows its Space Resource, so the drawing can show another Map by the
   * time the question is answered; the answer still removes from the Map named.
   */
  it('refuses a removal derived against a different Map from its confirmation', () => {
    const { spaceSession, app } = removalSession();
    const before = spaceSession.getState().working;
    expect(
      app.surface.authoring.complete({
        kind: 'removed-resource-from-map',
        resourceIds: [A],
        confirmation: { mapId: OTHER_MAP_ID, edgeKeys: new Set() },
      }),
    ).toMatchObject({ kind: 'refused', refusal: { code: 'map-removal-map-changed' } });
    expect(spaceSession.getState().working).toBe(before);
  });

  it('removes nothing from a Map the question never named', async () => {
    const { spaceSession, app } = removalSession();
    const drawn = (mapId: typeof MAP_ID): DrawnSurfaceContext => ({
      kind: 'drawn',
      mapId,
      graphId: null,
      policy: 'authoring',
      occurrence: SPACE_ID,
    });
    const surface = createMapSurface(app, () => drawn(MAP_ID));
    const mapIn = (mapId: typeof MAP_ID) =>
      spaceSession.getState().working.document.maps?.find((m) => m.id === mapId);

    removeFromMapAsking({
      surface,
      commandOutcomes: app.commandOutcomes,
      deleteConfirmation: app.deleteConfirmation,
    })([A]);
    const asked = app.deleteConfirmation.getState().pending;
    expect(asked === null ? null : deleteQuestionTitle(asked)).toBe(
      'Remove “Opening…” from “Outline…”?',
    );

    surface.update(drawn(OTHER_MAP_ID));
    app.deleteConfirmation.confirm();
    await waitFor(() => expect(app.deleteConfirmation.getState().pending).toBeNull());

    expect(mapIn(OTHER_MAP_ID)?.positions).toHaveProperty(A);
    expect(mapIn(OTHER_MAP_ID)?.graphs[0]?.edges).toEqual([{ from: LONE, to: A }]);
  });
});
