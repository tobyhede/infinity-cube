import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { uuidSchema, type MapId, type Resource, type ResourceId, type UUID } from '@project/core';
import type { SpaceSessionState, SpaceSummary } from '@project/persistence';
import type { EntityActionGroup } from '@project/ui';
import { useAddressedResource } from '../src/addressed-resource';
import { authoringAvailability } from '../src/authoring-availability';
import type { BrowserLocationState } from '../src/browser-location';
import { useCanvasRendering } from '../src/canvas-rendering';
import { CLIPBOARD_REFUSAL } from '../src/clipboard';
import { useDockChrome, type DockChromeInput } from '../src/dock-chrome';
import { useUnsettledLeaveGuard } from '../src/leave-guard';
import { mapView } from '../src/map-view';
import { useNameOnCreation } from '../src/name-on-creation';
import type { OpenSpace } from '../src/open-spaces';
import { useOpenSpacesStanding } from '../src/open-spaces-context';
import { useReferenceableSpaces } from '../src/referenceable-spaces';
import { useResourcePlacement } from '../src/resource-placement';
import { useResourceRailActions } from '../src/resource-rail-actions';
import { useResourcesDisclosure } from '../src/resources-disclosure';
import { useSpaceAddresses } from '../src/space-addresses';
import type { SpaceResourceTarget } from '../src/space-resource-lifecycle';
import { useSpaceResourceTargetTitles } from '../src/space-resource-targets';
import { useMapSurface } from '../src/use-map-surface';
import { useAuthoringAvailability, type AuthoringFacts } from '../src/use-authoring-availability';
import { useVisibleCentre } from '../src/visible-centre';
import {
  GRAPH_ID,
  MAP_ID,
  OTHER_MAP_ID,
  OUTSIDE,
  PLACED_A,
  SPACE_ID,
  derivationSpace,
  openDerivationSpace,
} from './app-derivation-fixtures';
import { mintingIds } from './minting';

/**
 * The hooks `App` composes, each driven on its own.
 *
 * Collaborators are the real composition where the hook spends one, and a
 * narrow stand-in where the hook's interface is narrow.
 */

const CREATED = uuidSchema.parse('00000000-0000-4000-8000-0000000000c1');
const CREATED_NEXT = uuidSchema.parse('00000000-0000-4000-8000-0000000000c2');
const TARGET_SPACE = uuidSchema.parse('00000000-0000-4000-8000-0000000000d1');

/** An observable value, as the stores these hooks subscribe to publish one. */
const observable = <State,>(initial: State) => {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish: (next: State) => {
      state = next;
      for (const listener of listeners) listener();
    },
  };
};

/** The fixture's drawn Map. */
const drawnMap = (mapId: MapId = MAP_ID) => {
  const resolved = derivationSpace().lookup.map(mapId);
  if (resolved === undefined) throw new Error('The fixture has no drawn Map.');
  return resolved.map;
};

const placedIds = (opened: OpenSpace, mapId: MapId = MAP_ID): readonly string[] =>
  Object.keys(
    opened.session.getState().working.document.maps?.find(({ id }) => id === mapId)?.positions ??
      {},
  );

describe('useOpenSpacesStanding', () => {
  it('reads an isolated mount as the Space on the canvas, with no open set', () => {
    const { result } = renderHook(() => useOpenSpacesStanding(SPACE_ID));
    expect(result.current).toEqual({ spaces: null, active: true });
  });
});

describe('useAddressedResource', () => {
  const recording = () => {
    const calls: string[] = [];
    return {
      calls,
      selection: {
        getState: () => ({
          selectResource: (id: ResourceId) => calls.push(`select ${id}`),
          clearSelection: () => calls.push('clear'),
        }),
      },
      continuation: {
        request: ({ then }: { readonly then: string }) => calls.push(`continue ${then}`),
      },
    };
  };

  it('selects and reveals the addressed Resource, and clears once the address leaves it', () => {
    const location = observable<BrowserLocationState>({
      addressedResourceId: PLACED_A,
      destinationNotFound: false,
    });
    const { calls, selection, continuation } = recording();
    const { result } = renderHook(() =>
      useAddressedResource(location, selection, continuation, MAP_ID),
    );

    expect(result.current.addressedResourceId).toBe(PLACED_A);
    expect(calls).toEqual([`select ${PLACED_A}`, 'continue reveal']);

    act(() => location.publish({ addressedResourceId: null, destinationNotFound: true }));
    expect(result.current).toEqual({ addressedResourceId: null, destinationNotFound: true });
    expect(calls.at(-1)).toBe('clear');
  });

  it('selects the same Resource again on another Map', () => {
    const location = observable<BrowserLocationState>({
      addressedResourceId: PLACED_A,
      destinationNotFound: false,
    });
    const { calls, selection, continuation } = recording();
    const { rerender } = renderHook(
      ({ mapId }: { readonly mapId: MapId }) =>
        useAddressedResource(location, selection, continuation, mapId),
      { initialProps: { mapId: MAP_ID } },
    );
    rerender({ mapId: OTHER_MAP_ID });
    expect(calls.filter((call) => call === `select ${PLACED_A}`)).toHaveLength(2);
  });
});

describe('useVisibleCentre', () => {
  it('anchors at the origin until the canvas reports its centre', () => {
    const { result } = renderHook(() => useVisibleCentre());
    expect(result.current.centreAnchor()).toEqual({ x: 0, y: 0 });

    act(() => result.current.reportVisibleCentre(() => ({ x: 5, y: 6 })));
    expect(result.current.centreAnchor()).toEqual({ x: 5, y: 6 });

    act(() => result.current.reportVisibleCentre(null));
    expect(result.current.centreAnchor()).toEqual({ x: 0, y: 0 });
  });
});

describe('useReferenceableSpaces', () => {
  const summaries: readonly SpaceSummary[] = [{ id: TARGET_SPACE, title: 'Elsewhere' }];
  const newerSummaries: readonly SpaceSummary[] = [{ id: CREATED, title: 'Newer' }];

  it('reads nothing while hidden, then once per epoch while shown', async () => {
    const spaceSet = observable(0);
    const referenceableSpaces = vi.fn((_containing: UUID) =>
      Promise.resolve(spaceSet.getState() === 0 ? summaries : newerSummaries),
    );
    const source = { spaceSet, referenceableSpaces };
    const reportBreak = vi.fn();
    const containingSpaceId = () => SPACE_ID;
    const { result, rerender } = renderHook(
      ({ active }: { readonly active: boolean }) =>
        useReferenceableSpaces(active, source, containingSpaceId, reportBreak),
      { initialProps: { active: false } },
    );
    expect(referenceableSpaces).not.toHaveBeenCalled();

    rerender({ active: true });
    await waitFor(() => expect(result.current).toEqual(summaries));
    expect(referenceableSpaces).toHaveBeenCalledWith(SPACE_ID);

    act(() => spaceSet.publish(0));
    expect(referenceableSpaces).toHaveBeenCalledTimes(1);
    await act(async () => {
      spaceSet.publish(1);
      await referenceableSpaces.mock.results[1]?.value;
    });
    expect(referenceableSpaces).toHaveBeenCalledTimes(2);
    expect(result.current).toEqual(newerSummaries);
    expect(reportBreak).not.toHaveBeenCalled();
  });

  it('reports a failed read, answers an empty list, and reads no more while shown', async () => {
    const failure = new Error('unreachable');
    const source = {
      spaceSet: observable(0),
      referenceableSpaces: vi.fn((_containing: UUID) => Promise.reject(failure)),
    };
    const reportBreak = vi.fn();
    const containingSpaceId = () => SPACE_ID;
    const { result } = renderHook(() =>
      useReferenceableSpaces(true, source, containingSpaceId, reportBreak),
    );
    await waitFor(() => expect(reportBreak).toHaveBeenCalledWith(failure));
    expect(result.current).toEqual([]);
    expect(source.referenceableSpaces).toHaveBeenCalledTimes(1);
  });

  /** Two reads the test answers itself, in whichever order it chooses. */
  const controlledReads = () => {
    const pending: PromiseWithResolvers<readonly SpaceSummary[]>[] = [];
    const referenceableSpaces = vi.fn((_containing: UUID) => {
      const read = Promise.withResolvers<readonly SpaceSummary[]>();
      pending.push(read);
      return read.promise;
    });
    const spaceSet = observable(0);
    const source = { spaceSet, referenceableSpaces };
    const reportBreak = vi.fn();
    const containingSpaceId = () => SPACE_ID;
    const hook = renderHook(
      ({ active }: { readonly active: boolean }) =>
        useReferenceableSpaces(active, source, containingSpaceId, reportBreak),
      { initialProps: { active: true } },
    );
    act(() => spaceSet.publish(1));
    const [older, newer] = pending;
    if (older === undefined || newer === undefined) throw new Error('Two reads were not started.');
    return { ...hook, spaceSet, pending, older, newer, referenceableSpaces, reportBreak };
  };

  /** Answers one read and lets the hook's continuation run inside `act`. */
  const answer = (
    read: PromiseWithResolvers<readonly SpaceSummary[]>,
    answered: readonly SpaceSummary[],
  ) =>
    act(async () => {
      read.resolve(answered);
      await read.promise;
    });

  /** Fails one read and lets the hook's continuation run inside `act`. */
  const fail = (read: PromiseWithResolvers<readonly SpaceSummary[]>, failure: Error) =>
    act(async () => {
      read.reject(failure);
      await read.promise.catch(() => undefined);
    });

  it('keeps a newer answer when an older read fails after it', async () => {
    const failure = new Error('stale');
    const { result, rerender, older, newer, referenceableSpaces, reportBreak } = controlledReads();
    await answer(newer, newerSummaries);
    await fail(older, failure);

    expect(result.current).toEqual(newerSummaries);
    expect(reportBreak).toHaveBeenCalledWith(failure);
    rerender({ active: false });
    rerender({ active: true });
    expect(referenceableSpaces).toHaveBeenCalledTimes(2);
    expect(result.current).toEqual(newerSummaries);
  });

  it('keeps a newer answer when an older read succeeds after it', async () => {
    const { result, rerender, older, newer, referenceableSpaces } = controlledReads();
    await answer(newer, newerSummaries);
    await answer(older, summaries);

    expect(result.current).toEqual(newerSummaries);
    rerender({ active: false });
    rerender({ active: true });
    expect(referenceableSpaces).toHaveBeenCalledTimes(2);
  });

  it('retries the latest failed read on the next showing, and not before', async () => {
    const failure = new Error('unreachable');
    const { result, rerender, spaceSet, pending, older, newer, referenceableSpaces, reportBreak } =
      controlledReads();
    await answer(older, summaries);
    await fail(newer, failure);

    expect(reportBreak).toHaveBeenCalledWith(failure);
    expect(result.current).toEqual([]);
    expect(referenceableSpaces).toHaveBeenCalledTimes(2);
    rerender({ active: false });
    act(() => spaceSet.publish(2));
    expect(referenceableSpaces).toHaveBeenCalledTimes(2);
    rerender({ active: true });
    expect(referenceableSpaces).toHaveBeenCalledTimes(3);
    const retry = pending[2];
    if (retry === undefined) throw new Error('The next showing did not retry.');
    await answer(retry, summaries);
    expect(result.current).toEqual(summaries);
  });
});

describe('useResourcePlacement', () => {
  const place = (opened: OpenSpace) =>
    renderHook(
      ({ presenting, mapId, replacementEpoch }) =>
        useResourcePlacement(opened, {
          map: drawnMap(mapId),
          presenting,
          replacementEpoch,
          reportBreak: () => undefined,
        }),
      { initialProps: { presenting: false, mapId: MAP_ID, replacementEpoch: 0 } },
    );

  it('adds a Resource at the visible centre and continues in its Title', async () => {
    const opened = openDerivationSpace(mintingIds(CREATED));
    const { result } = place(opened);
    act(() => result.current.reportVisibleCentre(() => ({ x: 70, y: 80 })));

    await act(async () => {
      result.current.createFromDock('markdown');
      await Promise.resolve();
    });

    expect(placedIds(opened)).toContain(CREATED);
    expect(opened.app.continuation.getState().pending).toEqual({
      target: { kind: 'resource', resourceId: CREATED },
      select: true,
      then: 'rename',
    });
  });

  it('runs a second quick canvas Add Resource, which is not a Dock press and so not single flight', async () => {
    const opened = openDerivationSpace(mintingIds(CREATED, CREATED_NEXT));
    const { result } = place(opened);
    act(() => result.current.reportVisibleCentre(() => ({ x: 70, y: 80 })));

    await act(async () => {
      result.current.createOnCanvas('markdown');
      result.current.createOnCanvas('markdown');
      await Promise.resolve();
    });

    expect(placedIds(opened)).toEqual(expect.arrayContaining([CREATED, CREATED_NEXT]));
  });

  it('ignores a second quick Dock press of the same kind', async () => {
    const opened = openDerivationSpace(mintingIds(CREATED, CREATED_NEXT));
    const { result } = place(opened);
    act(() => result.current.reportVisibleCentre(() => ({ x: 70, y: 80 })));

    await act(async () => {
      result.current.createFromDock('markdown');
      result.current.createFromDock('markdown');
      await Promise.resolve();
    });

    expect(placedIds(opened)).toContain(CREATED);
    expect(placedIds(opened)).not.toContain(CREATED_NEXT);
  });

  it('creates an Ur Resource at the visible centre and continues in its Title', async () => {
    const opened = openDerivationSpace(mintingIds(CREATED));
    const { result } = place(opened);
    act(() => result.current.reportVisibleCentre(() => ({ x: 70, y: 80 })));

    await act(async () => {
      result.current.createFromDock('ur');
      await Promise.resolve();
    });

    expect(opened.app.currentSpace().lookup.resource(CREATED)?.kind).toBe('ur');
    expect(placedIds(opened)).toContain(CREATED);
    expect(opened.app.continuation.getState().pending).toEqual({
      target: { kind: 'resource', resourceId: CREATED },
      select: true,
      then: 'rename',
    });
  });

  it('places a Resource once when settlement delivers the same drop again', () => {
    const opened = openDerivationSpace();
    const { result } = place(opened);
    const drop = () => result.current.dropExistingResource(OUTSIDE, { x: 1, y: 2 });
    const settle = vi.fn().mockImplementationOnce(drop);
    const complete = vi.spyOn(opened.app.surface.authoring, 'complete');

    act(() => result.current.startResourceDrag(OUTSIDE, settle));
    act(drop);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(settle).toHaveBeenCalledTimes(1);
    expect(settle).toHaveBeenCalledWith(null);
    expect(placedIds(opened)).toContain(OUTSIDE);
  });

  it('ignores a Resource drop before any row starts a drag', () => {
    const opened = openDerivationSpace();
    const { result } = place(opened);
    const complete = vi.spyOn(opened.app.surface.authoring, 'complete');

    act(() => result.current.dropExistingResource(OUTSIDE, { x: 1, y: 2 }));

    expect(complete).not.toHaveBeenCalled();
  });

  it('ignores both a mismatched drop and a later matching drop', () => {
    const opened = openDerivationSpace();
    const { result } = place(opened);
    const complete = vi.spyOn(opened.app.surface.authoring, 'complete');
    const settle = vi.fn();
    const anchor = { x: 1, y: 2 };

    act(() => {
      result.current.startResourceDrag(OUTSIDE, settle);
      result.current.dropExistingResource(PLACED_A, anchor);
      result.current.dropExistingResource(OUTSIDE, anchor);
    });

    expect(complete).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
  });

  it('ends a Resource drag before its drop arrives', () => {
    const opened = openDerivationSpace();
    const { result } = place(opened);
    const complete = vi.spyOn(opened.app.surface.authoring, 'complete');
    const settle = vi.fn();

    act(() => {
      result.current.startResourceDrag(OUTSIDE, settle);
      result.current.endDrag();
      result.current.dropExistingResource(OUTSIDE, { x: 1, y: 2 });
    });

    expect(complete).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
  });

  it('settles a later Resource drag once after the earlier Space placement answers', async () => {
    const opened = openDerivationSpace(mintingIds(CREATED));
    const { result } = place(opened);
    const spaceAnswer = Promise.withResolvers<string | null>();
    const settleResource = vi.fn();
    const anchor = { x: 1, y: 2 };

    act(() => {
      result.current.startSpaceDrag({ id: TARGET_SPACE, title: 'Target' }, spaceAnswer.resolve);
      result.current.dropSpace(TARGET_SPACE, anchor);
      result.current.startResourceDrag(OUTSIDE, settleResource);
    });
    await act(async () => {
      await spaceAnswer.promise;
    });
    expect(settleResource).not.toHaveBeenCalled();
    act(() => {
      result.current.dropExistingResource(OUTSIDE, anchor);
      result.current.dropExistingResource(OUTSIDE, anchor);
    });
    expect(settleResource).toHaveBeenCalledTimes(1);
    expect(settleResource).toHaveBeenCalledWith(null);
    expect(placedIds(opened)).toContain(OUTSIDE);
  });

  it.each([
    ['presenting', { presenting: true, mapId: MAP_ID, replacementEpoch: 0 }],
    ['a Map change', { presenting: false, mapId: OTHER_MAP_ID, replacementEpoch: 0 }],
    ['replacement', { presenting: false, mapId: MAP_ID, replacementEpoch: 1 }],
  ] as const)('discards a pending Resource drag on %s', (_reason, changed) => {
    const opened = openDerivationSpace();
    const { result, rerender } = place(opened);
    const settle = vi.fn();

    act(() => result.current.startResourceDrag(OUTSIDE, settle));
    rerender(changed);
    rerender({ presenting: false, mapId: MAP_ID, replacementEpoch: changed.replacementEpoch });
    act(() => result.current.dropExistingResource(OUTSIDE, { x: 1, y: 2 }));

    expect(settle).not.toHaveBeenCalled();
    expect(placedIds(opened)).not.toContain(OUTSIDE);
  });
});

describe('useCanvasRendering', () => {
  it('lays the Map out and hands the projection to the render adapter', async () => {
    const opened = openDerivationSpace();
    const view = mapView(derivationSpace(), MAP_ID);
    const { result } = renderHook(() =>
      useCanvasRendering(opened.app.adapter, {
        projection: view.projection,
        mapPlacement: view.mapPlacement,
        activeGraphId: GRAPH_ID,
      }),
    );
    expect(result.current.canvas.kind).toBe('placeholder');

    await waitFor(() => expect(result.current.hasResourcesOnCanvas).toBe(true));
    expect(result.current.canvas.kind).toBe('resources');
    expect(result.current.projected?.nodes.map(({ id }) => id)).toEqual(
      view.placedResources.map(({ id }) => id),
    );

    act(() => result.current.selectResource(PLACED_A));
    expect(result.current.selection).toEqual({ kind: 'resource', resourceId: PLACED_A });
  });
});

describe('useMapSurface', () => {
  it("holds the view's identity across re-renders while the Space and Map hold", async () => {
    const { app } = openDerivationSpace();
    const { result, rerender } = renderHook(() =>
      useMapSurface(app, app.surface, {
        presenting: false,
        spaceOnCanvas: true,
      }),
    );
    await waitFor(() => expect(result.current.canvasRendering.hasResourcesOnCanvas).toBe(true));
    const first = result.current.view;

    rerender();
    expect(result.current.view).toBe(first);
    expect(result.current.view.projection).toBe(first.projection);
    expect(result.current.view.mapPlacement).toBe(first.mapPlacement);
    expect(result.current.view.placedResources).toBe(first.placedResources);

    act(() => app.navigation.selectMap(OTHER_MAP_ID));
    rerender();
    await waitFor(() => expect(result.current.view.selectedMap.map.id).toBe(OTHER_MAP_ID));
    await waitFor(() =>
      expect(result.current.canvasRendering.projected?.nodes.map(({ id }) => id)).toEqual([
        OUTSIDE,
      ]),
    );
    expect(result.current.view.projection).not.toBe(first.projection);
  });
});

describe('useAuthoringAvailability', () => {
  const facts: AuthoringFacts = {
    editable: true,
    replacingImage: false,
    presenting: false,
    spaceOnCanvas: true,
    editingEmbeddedMap: false,
    editingSource: false,
  };
  const withheld = authoringAvailability({
    ...facts,
    editingResourceBody: false,
    editingResourceTitle: false,
    editingChromeTitle: true,
  });

  it('answers from the editing reports it holds', () => {
    const { result } = renderHook(() => useAuthoringAvailability(facts, 0));
    act(() => result.current.setEditingChromeTitle(true));
    expect(result.current.availability).toEqual(withheld);
  });

  it('ends a chrome rename on a replacement', () => {
    const { result, rerender } = renderHook(
      ({ epoch }: { readonly epoch: number }) => useAuthoringAvailability(facts, epoch),
      { initialProps: { epoch: 0 } },
    );
    act(() => result.current.setEditingChromeTitle(true));
    rerender({ epoch: 1 });
    expect(result.current.availability).not.toEqual(withheld);
    expect(result.current.availability.chromeTitleEdit).toBe(true);
  });

  it('ends a chrome rename that is no longer available', () => {
    const { result, rerender } = renderHook(
      ({ presenting }: { readonly presenting: boolean }) =>
        useAuthoringAvailability({ ...facts, presenting }, 0),
      { initialProps: { presenting: false } },
    );
    act(() => result.current.setEditingChromeTitle(true));
    rerender({ presenting: true });
    rerender({ presenting: false });
    expect(result.current.availability).not.toEqual(withheld);
  });
});

describe('useResourcesDisclosure', () => {
  const outside: readonly Resource[] = derivationSpace().resources.filter(
    ({ id }) => id === OUTSIDE,
  );

  it('asks once for an address the Map leaves out, and drops the ask when the list goes', () => {
    const { result, rerender } = renderHook(
      ({ available, resources }: { readonly available: boolean; resources: readonly Resource[] }) =>
        useResourcesDisclosure(available, {
          addressedResourceId: OUTSIDE,
          mapId: MAP_ID,
          resourcesOutsideMap: resources,
        }),
      { initialProps: { available: true, resources: outside } },
    );
    const asked = result.current;
    expect(asked).toEqual({ resourceId: OUTSIDE });

    rerender({ available: true, resources: [...outside] });
    expect(result.current).toBe(asked);

    rerender({ available: false, resources: outside });
    expect(result.current).toBeNull();
  });
});

describe('useSpaceAddresses', () => {
  it('reports a copy the clipboard refused, until it is dismissed', async () => {
    const location = { href: () => 'http://localhost/spaces/x' };
    const space = { id: SPACE_ID, title: 'Space' };
    const { result, rerender } = renderHook(() => useSpaceAddresses(location, space));
    const actions = result.current.entityActions;

    let copied: boolean | undefined;
    await act(async () => {
      copied = await result.current.copyProductDestination({ kind: 'space', spaceId: SPACE_ID });
    });
    expect(copied).toBe(false);
    expect(result.current.clipboardFailure).toBe(CLIPBOARD_REFUSAL);

    act(() => result.current.dismissClipboardFailure());
    expect(result.current.clipboardFailure).toBeNull();

    rerender();
    expect(result.current.entityActions).toBe(actions);
  });
});

describe('useResourceRailActions', () => {
  const railFor = (opened: OpenSpace, available: boolean) => {
    const space = derivationSpace();
    return renderHook(() =>
      useResourceRailActions(opened.app, {
        space,
        map: drawnMap(),
        entityActions: () => [[{ id: 'copy-link', label: 'Copy link', onSelect: () => 'done' }]],
        availability: {
          addResource: available,
          authorOnCanvas: available,
          deleteResource: available,
          leaveMap: available,
        },
        editingResourceBody: false,
        createFromResource: () => 'done',
        spaces: null,
      }),
    );
  };
  const connect: EntityActionGroup = [
    { id: 'connect-resource', label: 'Connect to Resource', onSelect: () => 'done' },
  ];
  const ids = (groups: ReturnType<ReturnType<typeof railFor>['result']['current']>) =>
    groups.map((group) => group.map(({ id }) => id));

  it('offers no commands for a Resource the Space no longer has', () => {
    const { result } = railFor(openDerivationSpace(), true);
    expect(result.current(CREATED, connect)).toEqual([]);
  });

  it('offers what availability allows, and Remove from Map asks before taking Edges, then removes', async () => {
    const opened = openDerivationSpace();
    expect(ids(railFor(opened, false).result.current(PLACED_A, connect))).toEqual([
      ['connect-resource'],
      ['copy-link'],
    ]);

    const groups = railFor(opened, true).result.current(PLACED_A, connect);
    expect(ids(groups)).toEqual([
      ['create-reference'],
      ['connect-resource'],
      ['copy-link'],
      ['remove-from-map', 'delete-resource'],
    ]);
    act(() => {
      void groups[3]?.[0]?.onSelect(null);
    });
    // PLACED_A ends an Edge on this Map, so the removal asks first (UI-85).
    expect(opened.app.deleteConfirmation.getState().pending?.subject.kind).toBe('removal');
    expect(placedIds(opened)).toContain(PLACED_A);
    act(() => opened.app.deleteConfirmation.confirm());
    await waitFor(() => expect(placedIds(opened)).not.toContain(PLACED_A));
  });
});

describe('useSpaceResourceTargetTitles', () => {
  it('names each referenced Space by its target Title', async () => {
    const target: SpaceResourceTarget = { id: TARGET_SPACE, title: 'Elsewhere', maps: [] };
    const resources: readonly Resource[] = [
      {
        id: CREATED,
        title: 'Frame',
        kind: 'space',
        content: { spaceId: TARGET_SPACE, map: MAP_ID, graph: GRAPH_ID },
      },
    ];
    const source = {
      target: (spaceId: UUID) => Promise.resolve(spaceId === TARGET_SPACE ? target : undefined),
    };
    const { result } = renderHook(() => useSpaceResourceTargetTitles(source, resources));
    await waitFor(() => expect(result.current.titleById.get(TARGET_SPACE)).toBe('Elsewhere'));
    expect(result.current.targets.get(TARGET_SPACE)).toBe(target);
  });
});

describe('useNameOnCreation', () => {
  it('follows the continuation to the Resource a creation names', () => {
    const { app } = openDerivationSpace();
    const { result } = renderHook(() => useNameOnCreation(app.continuation));
    expect(result.current).toBeNull();

    act(() =>
      app.continuation.request({
        target: { kind: 'resource', resourceId: PLACED_A },
        select: true,
        then: 'rename',
      }),
    );
    expect(result.current).toBe(PLACED_A);
  });
});

/** What the leave guard is rendered with. */
interface LeaveGuardProps {
  readonly kind: SpaceSessionState['persistence']['kind'];
  readonly replacingImage?: boolean;
}

describe('useUnsettledLeaveGuard', () => {
  const leave = (): boolean => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('asks before leaving only while persistence is unsettled', () => {
    const initialProps: LeaveGuardProps = { kind: 'settled' };
    const { rerender, unmount } = renderHook(({ kind }) => useUnsettledLeaveGuard(kind), {
      initialProps,
    });
    expect(leave()).toBe(false);
    rerender({ kind: 'pending' });
    expect(leave()).toBe(true);
    unmount();
    expect(leave()).toBe(false);
  });

  it('asks before leaving while an image replacement runs, even with persistence settled', () => {
    const initialProps: LeaveGuardProps = { kind: 'settled', replacingImage: false };
    const { rerender, unmount } = renderHook(
      ({ kind, replacingImage }) => useUnsettledLeaveGuard(kind, replacingImage),
      { initialProps },
    );
    expect(leave()).toBe(false);
    rerender({ kind: 'settled', replacingImage: true });
    expect(leave()).toBe(true);
    rerender({ kind: 'settled', replacingImage: false });
    expect(leave()).toBe(false);
    unmount();
  });
});

describe('useDockChrome', () => {
  const chromeFor = (opened: OpenSpace, activeGraphId: DockChromeInput['activeGraphId']) => {
    const space = derivationSpace(opened.session.getState().working);
    const view = mapView(space, MAP_ID);
    const location = { chooseMap: vi.fn(), activateGraph: vi.fn() };
    const availability = authoringAvailability({
      editable: true,
      replacingImage: false,
      presenting: false,
      editingResourceBody: false,
      editingResourceTitle: false,
      editingChromeTitle: false,
      spaceOnCanvas: true,
      editingEmbeddedMap: false,
      editingSource: false,
    });
    const containingSpaceId = () => SPACE_ID;
    const reportBreak = () => undefined;
    const placement = renderHook(() =>
      useResourcePlacement(opened, {
        map: view.selectedMap.map,
        presenting: false,
        replacementEpoch: 0,
        reportBreak,
      }),
    ).result.current;
    return renderHook(() =>
      useDockChrome(opened, location, {
        space,
        map: view.selectedMap.map,
        projection: view.projection,
        activeGraphId,
        presenting: false,
        present: opened.app.navigation.present,
        active: false,
        persistence: { kind: 'settled' },
        replacementEpoch: 0,
        availability,
        onRenamingChange: () => undefined,
        entityActions: () => [],
        spaces: null,
        resources: {
          outside: view.resourcesOutsideMap,
          memberships: view.membershipsOutsideMap,
          spaceTitleById: new Map(),
          spaceSelectionNameById: new Map(),
          disclose: null,
          addressedResourceId: null,
          placement,
        },
        containingSpaceId,
        reportBreak,
      }),
    );
  };

  it('draws no Dock while the Map shows no Active Graph', () => {
    expect(chromeFor(openDerivationSpace(), null).result.current.chrome).toBeNull();
  });

  it('draws the Space, Map, Graph and Resources the canvas draws', () => {
    const chrome = chromeFor(openDerivationSpace(), GRAPH_ID).result.current.chrome;
    expect(chrome?.canvas.selected.id).toBe(MAP_ID);
    expect(chrome?.graph.active.id).toBe(GRAPH_ID);
    expect(chrome?.graph.presentDisabled).toBe(false);
    expect(chrome?.resources.list.resources.map(({ id }) => id)).toEqual([OUTSIDE]);
    // An isolated mount has no open set to exit into.
    expect(chrome?.space.exitDisabled).toBe(true);
  });

  it('renames the Space through Authoring', () => {
    const opened = openDerivationSpace();
    const chrome = chromeFor(opened, GRAPH_ID).result.current.chrome;
    let answer: string | null | undefined;
    act(() => {
      answer = chrome?.space.onRename?.('Renamed');
    });
    expect(answer).toBeNull();
    expect(opened.session.getState().working.document.title).toBe('Renamed');
  });

  it("creates a markdown Resource on the drawing Map from the Create cluster's press", async () => {
    const opened = openDerivationSpace(mintingIds(CREATED));
    const chrome = chromeFor(opened, GRAPH_ID).result.current.chrome;
    await act(async () => {
      chrome?.resources.create.find(({ kind }) => kind === 'markdown')?.create();
      await Promise.resolve();
    });
    expect(placedIds(opened)).toContain(CREATED);
  });

  it('adds a Graph to the drawing Map', () => {
    const opened = openDerivationSpace(mintingIds(CREATED));
    const chrome = chromeFor(opened, GRAPH_ID).result.current.chrome;
    act(() => chrome?.graph.onCreate?.());
    const drawn = opened.session.getState().working.document.maps?.find(({ id }) => id === MAP_ID);
    expect(drawn?.graphs.map(({ id }) => id)).toEqual([GRAPH_ID, CREATED]);
  });

  it('creates a Map, forgetting whether the last creation moved the caret', async () => {
    const opened = openDerivationSpace();
    const { result } = chromeFor(opened, GRAPH_ID);
    const chrome = result.current.chrome;
    // An earlier creation whose caret did land in the new Map's name.
    result.current.onChromeContinuationLand();
    expect(chrome?.canvas.didCreateMoveCaret()).toBe(true);
    await act(async () => {
      chrome?.canvas.onCreate?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(opened.session.getState().working.document.maps).toHaveLength(3);
    });
    expect(chrome?.canvas.didCreateMoveCaret()).toBe(false);
  });

  const mapIds = (opened: OpenSpace) =>
    opened.session.getState().working.document.maps?.map(({ id }) => id);
  const noFallback = () => null;

  it('asks before deleting the drawing Map, naming it and what goes with it', () => {
    const opened = openDerivationSpace();
    const chrome = chromeFor(opened, GRAPH_ID).result.current.chrome;
    act(() => chrome?.canvas.onDelete?.(noFallback));
    expect(opened.app.deleteConfirmation.getState().pending).toMatchObject({
      subject: { kind: 'map', name: 'Map 1' },
      from: 'space',
      description: 'Deletes this Map and all its Graphs. Its Resources stay in the Space.',
      focusFallback: noFallback,
    });
    expect(mapIds(opened)).toEqual([MAP_ID, OTHER_MAP_ID]);
  });

  it('deletes the drawing Map on Delete and leaves the survivor', async () => {
    const opened = openDerivationSpace();
    const chrome = chromeFor(opened, GRAPH_ID).result.current.chrome;
    act(() => chrome?.canvas.onDelete?.(noFallback));
    await act(async () => {
      opened.app.deleteConfirmation.confirm();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mapIds(opened)).toEqual([OTHER_MAP_ID]);
    });
    await waitFor(() => expect(opened.app.deleteConfirmation.getState().pending).toBeNull());
  });

  /** The drawing Map with a second Graph, made Active, so Delete Graph is offered. */
  const withSecondGraph = () => {
    const opened = openDerivationSpace(mintingIds(CREATED));
    const chrome = chromeFor(opened, GRAPH_ID).result.current.chrome;
    act(() => chrome?.graph.onCreate?.());
    return opened;
  };
  const graphIds = (opened: OpenSpace) =>
    opened.session
      .getState()
      .working.document.maps?.find(({ id }) => id === MAP_ID)
      ?.graphs.map(({ id }) => id);

  it('asks before deleting the Active Graph, naming it and its Map', () => {
    const opened = withSecondGraph();
    const chrome = chromeFor(opened, CREATED).result.current.chrome;
    act(() => chrome?.graph.onDelete?.(noFallback));
    expect(opened.app.deleteConfirmation.getState().pending).toMatchObject({
      subject: { kind: 'graph', name: chrome?.graph.active.title },
      from: { map: 'Map 1' },
      description: 'Deletes this Graph and all its Edges.',
      focusFallback: noFallback,
    });
    expect(graphIds(opened)).toEqual([GRAPH_ID, CREATED]);
  });

  it('deletes the Active Graph on Delete and continues on the survivor', async () => {
    const opened = withSecondGraph();
    const chrome = chromeFor(opened, CREATED).result.current.chrome;
    act(() => chrome?.graph.onDelete?.(noFallback));
    await act(async () => {
      opened.app.deleteConfirmation.confirm();
      await Promise.resolve();
    });
    await waitFor(() => expect(graphIds(opened)).toEqual([GRAPH_ID]));
    expect(opened.app.navigation.getState().activeGraphId).toBe(GRAPH_ID);
  });

  it('leaves the Active Graph standing when the question is cancelled', () => {
    const opened = withSecondGraph();
    const chrome = chromeFor(opened, CREATED).result.current.chrome;
    act(() => chrome?.graph.onDelete?.(noFallback));
    act(() => opened.app.deleteConfirmation.cancel());
    expect(opened.app.deleteConfirmation.getState().pending).toBeNull();
    expect(graphIds(opened)).toEqual([GRAPH_ID, CREATED]);
  });

  it('leaves the drawing Map standing when the question is cancelled', () => {
    const opened = openDerivationSpace();
    const chrome = chromeFor(opened, GRAPH_ID).result.current.chrome;
    act(() => chrome?.canvas.onDelete?.(noFallback));
    act(() => opened.app.deleteConfirmation.cancel());
    expect(opened.app.deleteConfirmation.getState().pending).toBeNull();
    expect(mapIds(opened)).toEqual([MAP_ID, OTHER_MAP_ID]);
  });
});
