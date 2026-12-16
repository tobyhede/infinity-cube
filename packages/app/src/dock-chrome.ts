import { protectionReason } from './resource-action-availability';
import { dockCommandAvailability } from './dock-command-availability';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  graphHeadShape,
  type Graph,
  type GraphHeadShape,
  type GraphId,
  type Map as SpaceMap,
  type Resource,
  type ResourceId,
  type UUID,
} from '@project/core';
import type { Space } from '@project/graph';
import type { ObserverErrorReporter, SpaceSessionState } from '@project/persistence';
import { FALLBACK_GRAPH_COLOR, type EntityActionGroup } from '@project/ui';
import type { AuthoringAvailability } from './authoring-availability';
import { authoringRefusalMessage } from './authoring-refusal';
import { dockExitOutcome } from './dock-exit-outcome';
import type { BrowserLocation } from './browser-location';
import type { PendingCanvasProjection } from './canvas-projection';
import type {
  DockChrome,
  DockCreate,
  DockResourcesList,
  SpaceExitReport,
} from './components/command-dock-chrome';
import { COPY_LINK_ACTION_ID, type EntityCommandId, type SpaceEntity } from './entity-actions';
import { offered, renameDraftAnswer } from './authoring-commands';
import { graphDeletionWords, topLevelGraphAuthoringCommands } from './graph-authoring-commands';
import { mapDeletionWords, topLevelMapAuthoringCommands } from './map-authoring-commands';
import type { OpenSpace, OpenSpaces, RejectedExitConfirmation } from './open-spaces';
import { DOCK_CREATIONS, type ResourcePlacementCommands } from './resource-placement';
import { CANVAS } from './space-authoring';
import type { ResourcesDisclosure } from './resources-disclosure';
import { useReferenceableSpaces } from './referenceable-spaces';

/** The Dock's Creates, in the build's plugin list order (ADR 0142). */
const ORDERED_DOCK_CREATIONS = DOCK_CREATIONS;

/**
 * The Graph the Dock's Graph cluster names: the Active Graph, or nothing.
 *
 * A Map always owns at least one Graph — every Map is minted with one and
 * Authoring refuses the Edit that would empty it — but the type does not say
 * so, and a surface that asserted it would be asserting a domain rule from the
 * outside. `null` is drawn as no Dock at all, the same answer the canvas gives
 * for a Map it cannot resolve.
 *
 * **There is no falling back to the first visible Graph.** The Dock passes the
 * named Graph to Delete, Rename and Recolor, so a fallback would aim those at a
 * Graph the canvas is not drawing as active. The Dock reads exactly what the
 * canvas reads; a Navigation that names a Graph the Map no longer owns is
 * repaired where it arises (`space-authoring.ts`'s `reconcileNavigation`,
 * `active-graph-after-coordinated-recovery.test.ts`).
 */
export const activeGraphOf = (
  visibleGraphs: readonly Graph[],
  activeGraphId: GraphId | null,
): Graph | null => visibleGraphs.find((graph) => graph.id === activeGraphId) ?? null;

/** What the Resources cluster offers and what its rows do. */
export interface DockResourcesInput {
  /** The Resources the drawn Map leaves out. */
  readonly outside: readonly Resource[];
  readonly memberships: DockResourcesList['memberships'];
  readonly spaceTitleById: DockResourcesList['spaceTitleById'];
  readonly spaceSelectionNameById: DockResourcesList['spaceSelectionNameById'];
  readonly disclose: ResourcesDisclosure | null;
  readonly addressedResourceId: ResourceId | null;
  readonly placement: ResourcePlacementCommands;
}

export interface DockChromeInput {
  readonly space: Space;
  readonly map: SpaceMap;
  readonly projection: Pick<PendingCanvasProjection, 'visibleGraphs' | 'colors'>;
  readonly activeGraphId: GraphId | null;
  readonly presenting: boolean;
  /** Starts presenting the Active Graph, from the Dock's Present gesture. */
  readonly present: () => void;
  /** Whether this Space is the one on the canvas. */
  readonly active: boolean;
  readonly persistence: SpaceSessionState['persistence'];
  readonly replacementEpoch: number;
  readonly availability: AuthoringAvailability;
  /** Reported while one of the Dock's names is being renamed in place. */
  readonly onRenamingChange: (renaming: boolean) => void;
  readonly entityActions: (entity: SpaceEntity) => readonly EntityActionGroup[];
  readonly spaces: OpenSpaces | null;
  readonly resources: DockResourcesInput;
  /** The containing Space's id, read when the referenceable Spaces are. */
  readonly containingSpaceId: () => UUID;
  readonly reportBreak: ObserverErrorReporter;
}

/**
 * Whether Add Resource is offered as last committed, for a Create that asks
 * the host for its Resources after its press (a picker answering), and `false`
 * once the Dock that drew it has gone. Not a ref: it is read by the presses
 * the Dock builds during render.
 */
class CommittedAddResource {
  #available = false;
  readonly current = (): boolean => this.#available;
  /** Commit this answer, answering how to withdraw it when the Dock goes. */
  commit(available: boolean): () => void {
    this.#available = available;
    return () => {
      this.#available = false;
    };
  }
}

/**
 * The Creates the Dock draws, one per plugin creation it offers. Whether each
 * may run is answered once for the render, and both the control and its press
 * read that one answer, so they cannot disagree; a creation that asks for its
 * Resources after its press is asked again then. Every Create is withheld while
 * Add Resource is, and each while a creation of its own kind runs.
 */
export function dockCreates(
  placement: Pick<ResourcePlacementCommands, 'createFromDock' | 'creating'>,
  addResource: boolean,
  current: () => boolean,
): readonly DockCreate[] {
  return ORDERED_DOCK_CREATIONS.map(({ kind }) => {
    const available = addResource && !placement.creating.has(kind);
    return {
      kind,
      disabled: !available,
      create: () => {
        if (available) placement.createFromDock(kind, current);
      },
    };
  });
}

export interface DockChromeState {
  /** What the Command Dock draws, or `null` while there is no Active Graph to name. */
  readonly chrome: DockChrome | null;
  /** Spent by the chrome continuation when New Map's rename continuation lands. */
  readonly onChromeContinuationLand: () => void;
}

/**
 * Everything the Command Dock draws and every command it runs, for the Space on
 * this canvas — the Spaces its Resources list offers among them.
 *
 * Built each render rather than memoized: the availability answers it carries
 * are React state, so the capability the Dock draws a row from and the one it
 * invokes read the same render.
 */
export function useDockChrome(
  open: OpenSpace,
  location: Pick<BrowserLocation, 'chooseMap' | 'activateGraph'>,
  input: DockChromeInput,
): DockChromeState {
  const { app, spaceResources } = open;
  const { authoring, commandOutcomes } = app;
  const {
    space,
    map: selectedMap,
    projection,
    activeGraphId,
    presenting,
    present,
    active,
    persistence,
    replacementEpoch,
    availability,
    onRenamingChange,
    entityActions,
    spaces,
    resources,
    containingSpaceId,
    reportBreak,
  } = input;
  const referenceableSpaces = useReferenceableSpaces(
    active,
    spaceResources,
    containingSpaceId,
    reportBreak,
  );

  /** Set when New Map's chrome rename continuation actually lands. */
  const createMapMovedCaret = useRef(false);
  const onChromeContinuationLand = useCallback(() => {
    createMapMovedCaret.current = true;
  }, []);

  /**
   * Map Edits on the Space the canvas draws: rename while a chrome command may
   * run, creation while Add Map may, and deletion while entity Edits may.
   * Rebuilt when any answer moves.
   */
  const { chromeTitleEdit, createMap, entityEdits } = availability;
  const mapAuthoring = useMemo(
    () =>
      topLevelMapAuthoringCommands(
        { app, spaceResources },
        {
          rename: () => chromeTitleEdit,
          create: () => createMap,
          delete: () => entityEdits && availability.leaveMap,
        },
      ),
    [app, spaceResources, chromeTitleEdit, createMap, entityEdits, availability.leaveMap],
  );

  /**
   * Graph Edits on the Active Graph of the drawn Map: rename while a chrome
   * command may run, recolour, creation and deletion while entity Edits may.
   */
  const graphAuthoring = useMemo(
    () =>
      topLevelGraphAuthoringCommands(
        { app, spaceResources },
        {
          rename: () => chromeTitleEdit,
          recolor: () => entityEdits,
          create: () => entityEdits,
          delete: () => entityEdits,
        },
      ),
    [app, spaceResources, chromeTitleEdit, entityEdits],
  );

  /**
   * A Space rename from the Dock; a Map's and a Graph's go through their
   * authoring commands.
   *
   * The editor holds a refused draft open, so this answers the refusal's
   * sentence, and `null` for an Edit that landed. `unchanged` is `null` too: a
   * title the Space already has is the value the author already authored.
   */
  const renameSpace = useCallback(
    (title: string): string | null => {
      // No id: the Edit writes `document.title` on the session this
      // composition is closed over, which is the Space the Dock draws.
      const result = authoring.complete(CANVAS, { kind: 'renamed-space', title });
      return authoringRefusalMessage(result);
    },
    [authoring],
  );

  const [exitReport, setExitReport] = useState<SpaceExitReport | null>(null);
  /** The Space an exit is in flight over, or `null`. */
  const [exiting, setExiting] = useState<UUID | null>(null);
  /**
   * Exiting a Space, and the two ways it does not happen.
   *
   * The lifecycle is `openSpaces.exit`'s and this only draws it: `warning` is
   * the rejected-work question ADR 0068 makes Exit permit, answered by handing
   * the same `RejectedExitConfirmation` token back; `refused` names the recovery
   * the Space already has. `exited` reports nothing — the Space is gone from the
   * Open Spaces menu and the canvas has moved.
   *
   * One attempt at a time, and the previous answer goes with the new attempt:
   * `exit` waits on an in-flight commit, so a second press during that wait
   * would start a second run over an entry the first has not finished with.
   *
   * The title travels on the report because by the time it is drawn the Space
   * it names may no longer be the one on the canvas (ADR 0082).
   */
  const exitSpace = useCallback(
    (spaceId: UUID, confirmation?: RejectedExitConfirmation): void => {
      if (spaces === null) return;
      if (exiting !== null) return;
      const title = spaces.entry(spaceId)?.session.getState().working.document.title ?? space.title;
      setExiting(spaceId);
      setExitReport(null);
      void commandOutcomes
        .run('space-exit', async () => spaces.exit(spaceId, confirmation), { subject: title })
        .then((result) => setExitReport((last) => dockExitOutcome(last, result, spaceId, title)))
        .finally(() => setExiting(null));
    },
    [spaces, space.title, exiting, commandOutcomes],
  );

  const [committedCreate] = useState(() => new CommittedAddResource());
  useLayoutEffect(() => committedCreate.commit(availability.addResource));

  const activeGraph = activeGraphOf(projection.visibleGraphs, activeGraphId);
  if (activeGraph === null) return { chrome: null, onChromeContinuationLand };

  /**
   * One command out of an entity's own menu, spent by a cluster that draws its
   * own. *Which* address each entity offers is decided once, in
   * `entity-actions.tsx`; reading that decision out by id keeps the two
   * surfaces from disagreeing about what "Copy link" means. An id the entity
   * does not offer is simply absent.
   */
  const runEntityCommand = (entity: SpaceEntity, id: EntityCommandId) => () => {
    void entityActions(entity)
      .flat()
      .find((action) => action.id === id)
      ?.onSelect(null);
  };
  const mapGraphCommands = graphAuthoring.map(selectedMap.id);
  const activeGraphCommands = mapGraphCommands.graph(activeGraph.id);
  const { placement } = resources;
  const { centreAnchor } = placement;

  const commands = dockCommandAvailability(
    {
      availability,
      spaceId: space.id,
      metaSpaceId: spaces?.metaSpaceId ?? null,
      exiting,
      presenting,
      hasEdges: activeGraph.edges.length !== 0,
    },
    renameSpace,
    app.resourceDeletion.askToDelete,
  );

  const chrome: DockChrome = {
    onRenamingChange,
    // ADR 0042's epoch, handed down rather than acted on here: the editor a
    // replacement discards is a name control's own.
    replacementEpoch,
    navigate: availability.navigate,
    leaveMap: availability.leaveMap,
    replaceSession: availability.replaceSession,
    space: {
      title: space.title,
      currentSpaceId: space.id,
      opener: spaces?.opener(space.id) ?? null,
      listing: spaces?.listing() ?? [],
      // Behind `chromeTitleEdit` exactly as the Map and Graph names are: all
      // three are withdrawn together while something else owns the caret or the
      // canvas has no placement to edit against.
      onRename: commands.rename,
      onCopyLink: runEntityCommand({ kind: 'space' }, COPY_LINK_ACTION_ID),
      // Named by the title the Dock drew for the row: neither `select`'s own
      // refusal nor a thrown load failure carries one.
      onSelect: (spaceId, title) => {
        if (spaces === null) return;
        void commandOutcomes.run('space-open', async () => spaces.select(spaceId), {
          subject: title,
        });
      },
      onExit: exitSpace,
      // `openSpaces.exit`'s own rules, asked of the aggregate that enforces
      // them: Meta is permanent, and navigation may be withheld. With no
      // session there is nothing to exit into, so the command is unavailable
      // rather than absent.
      exitDisabled: commands.exitDisabled,
      exitReport,
      onDismissExitReport: () => setExitReport(null),
    },
    canvas: {
      maps: space.maps,
      selected: selectedMap,
      unavailableReason: protectionReason(
        app.pluginGate.protectedBy(space.resources.map((resource) => resource.id)),
      ),
      onSelect: location.chooseMap,
      // Each Map command is the press built from the capability that answers
      // its availability (`offered`), so the Dock draws a row unavailable
      // exactly when invoking it would answer so — the last Map included.
      onRename: offered(
        mapAuthoring.map(selectedMap.id).rename,
        (rename) => (title: string) =>
          renameDraftAnswer(commandOutcomes.run('map-manage', () => rename(title))),
      ),
      // One Edit creates and selects an empty Map with its one empty Graph
      // (ADR 0079), and the caret continues in its name.
      onCreate: offered(mapAuthoring.create, (create) => () => {
        createMapMovedCaret.current = false;
        void commandOutcomes.run('map-create', create, {
          completionMovesMap: true,
          continueAt: () => ({
            target: { kind: 'control', name: 'map-name' },
            select: false,
            then: 'rename',
          }),
        });
      }),
      didCreateMoveCaret: () => createMapMovedCaret.current,
      // Asked first, through the delete confirmation. Deleting the drawing Map
      // repoints every Space Resource that selected it and leaves the canvas on
      // the survivor, which is its completion's move.
      onDelete: offered(mapAuthoring.map(selectedMap.id).delete, (remove) => (focusFallback) => {
        app.deleteConfirmation.arm({
          ...mapDeletionWords(selectedMap),
          run: async () => {
            await commandOutcomes.run('map-delete', remove, { completionMovesMap: true });
          },
          focusFallback,
        });
      }),
      onCopyLink: runEntityCommand({ kind: 'map', map: selectedMap }, COPY_LINK_ACTION_ID),
    },
    graph: {
      graphs: projection.visibleGraphs,
      active: activeGraph,
      colorByGraphId: projection.colors,
      activeColor: projection.colors[activeGraph.id] ?? FALLBACK_GRAPH_COLOR,
      activeHeadShape: graphHeadShape(activeGraph),
      onActivate: location.activateGraph,
      // Each is the press built from the capability that answers it, addressed
      // to the Active Graph. A refused rename is said twice: inline, where the
      // editor holds the draft open, and as the `graph-edit` notice.
      onRename: offered(
        activeGraphCommands.rename,
        (rename) => (title: string) =>
          renameDraftAnswer(commandOutcomes.run('graph-edit', () => rename(title))),
      ),
      onRecolor: offered(activeGraphCommands.recolor, (recolor) => (color: string) => {
        commandOutcomes.run('graph-edit', () => recolor(color));
      }),
      onChangeHeadShape: offered(
        activeGraphCommands.changeHeadShape,
        (change) => (headShape: GraphHeadShape) => {
          commandOutcomes.run('graph-edit', () => change(headShape));
        },
      ),
      // The Edit makes the new Graph Active on this canvas; the caret stays
      // where it was.
      onCreate: offered(mapGraphCommands.create, (create) => () => {
        void commandOutcomes.run('graph-create', create);
      }),
      // Asked first, through the delete confirmation. Deleting the Active Graph
      // repoints every Space Resource that selected it and leaves the canvas on
      // the survivor, in the same Map.
      onDelete: offered(activeGraphCommands.delete, (remove) => (focusFallback) => {
        app.deleteConfirmation.arm({
          ...graphDeletionWords(activeGraph, selectedMap),
          run: async () => {
            await commandOutcomes.run('graph-delete', remove);
          },
          focusFallback,
        });
      }),
      onCopyLink: runEntityCommand(
        { kind: 'graph', graph: activeGraph, map: selectedMap },
        COPY_LINK_ACTION_ID,
      ),
      presenting,
      onPresent: present,
      // An empty Graph has nothing to traverse, which is a fact about the Graph
      // rather than about authoring availability; `availability.present` covers
      // a live content edit or chrome rename owning the keyboard.
      presentDisabled: commands.presentDisabled,
    },
    resources: {
      // The Dock draws this list and owns whether it is open, so what crosses
      // here is what the list shows and what a row does.
      list: {
        resources: resources.outside,
        allResources: space.resources,
        spaceTitleById: resources.spaceTitleById,
        spaceSelectionNameById: resources.spaceSelectionNameById,
        spaces: referenceableSpaces,
        onAddSpace: (row) => placement.addSpaceResourceFor(row, centreAnchor()),
        memberships: resources.memberships,
        disabled: !availability.resourcesView,
        disclose: resources.disclose,
        revealedResourceId: resources.addressedResourceId,
        // No focus continuation: an anchored list keeps the reader in it, so
        // adding several Resources costs one disclosure, and Escape is the way
        // out to the canvas.
        onAdd: (resource) => placement.addExistingResource(resource.id, centreAnchor(), false),
        // The confirmation the Resource's own Actions menu arms: a Resource no
        // Map places has no toolbar, and this list is where it is still named.
        onDelete: commands.deleteResource,
        deleteReason: (resource) => protectionReason(app.pluginGate.protectedBy([resource.id])),
        onDragStart: placement.startResourceDrag,
        onSpaceDragStart: placement.startSpaceDrag,
        onDragEnd: placement.endDrag,
      },
      // Each plugin's creation says what its press does (ADR 0142).
      create: dockCreates(placement, availability.addResource, committedCreate.current),
    },
    persistence: {
      state: persistence,
      active,
      onRetry: authoring.retryPersistence,
      // Entered rather than opened in a new tab, so the blocking Space is where
      // the author stands while resolving it.
      onOpenSpace:
        spaces === null
          ? null
          : (spaceId, title) => {
              void commandOutcomes.run('space-enter', async () => spaces.enter(spaceId), {
                subject: title,
              });
            },
      onAcceptRemote: authoring.acceptStoredSpace,
      onKeepLocal: authoring.keepLocalWork,
    },
  };
  return { chrome, onChromeContinuationLand };
}
