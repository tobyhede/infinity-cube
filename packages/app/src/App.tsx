import {
  endReplacedEdits,
  refreshTabNames,
  offerUnsavedDrafts,
  sourceTabsForSpace,
} from './source-edit-drawer';
import type { DrawnClipboardFailure } from './map-embedding/embedded-publication';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import type { ResourceId } from '@project/core';
import {
  Alert,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  AppShell,
  SourceEditorDrawerProvider,
  type EditorDrawerFrame,
} from '@project/ui';
import { createNonThrowingReporter } from '@project/persistence';
import { openEditorDrawer } from './reveal-clear-of-editor-drawer';
import { useResumeEditCommands } from './use-resume-edit-commands';
import { useSelectedSourceEdit } from './use-selected-source-edit';
import type { BrowserLocation } from './browser-location';
import type { OpenSpace } from './open-spaces';
import { resourceSizeVars } from './resource';
import { canRetreat, presentsFrom } from './navigation';
import { usePresentingKeys } from './presenting-keys';
import type { DestinationOpening } from './destination-opening';
import { useMountedEditsNotice, useOpenSpacesStanding } from './open-spaces-context';
import { useAddressedResource } from './addressed-resource';
import { useResourcePlacement } from './resource-placement';
import { useMapSurface } from './use-map-surface';
import { useResourcesDisclosure } from './resources-disclosure';
import { useSpaceAddresses } from './space-addresses';
import { useResourceRailActions } from './resource-rail-actions';
import { useUnsettledLeaveGuard } from './leave-guard';
import { useSpaceResourceTargetTitles } from './space-resource-targets';
import { useNameOnCreation } from './name-on-creation';
import { useDockChrome } from './dock-chrome';
import { SpaceCanvas } from './components/SpaceCanvas';
import { CanvasCentre } from './components/CanvasCentre';
import { CanvasContinuation } from './components/CanvasContinuation';
import { ChromeContinuation } from './components/ChromeContinuation';
import { ArmedDeleteConfirmation } from './components/DeleteConfirmation';
import { CommandDock } from './components/CommandDock';
import type { DockFrame } from './editor-drawer-inset';
import { PlacementFailure } from './components/PlacementFailure';
import { PlacementPending } from './components/PlacementPending';
import { PresentingStage } from './components/PresentingStage';
import { SourceEditDrawer } from './components/SourceEditDrawer';
import { useCommandDockInset } from './use-command-dock-inset';
import { ShortcutSheet } from './components/ShortcutSheet';
import { createKeyDispatcher, KeyDispatcherContext, useKeyCover } from './key-dispatcher';
import { useExclusiveRunning } from './plugin-host/plugin-gate-context';
import {
  CommandNotices,
  DrawnSpaceNotices,
  MountedEditsNotice,
  ShellNotice,
} from './components/ShellNotice';

export const createApp = (
  opened: OpenSpace,
  browserLocation: BrowserLocation,
  opening?: DestinationOpening,
) => {
  const { app: composition, session: spaceSession, spaceResources } = opened;
  const {
    currentSpace,
    navigation,
    authoring,
    adapter: useRenderAdapter,
    continuation,
    commandOutcomes,
    deleteConfirmation,
    reportObserverError,
  } = composition;
  /**
   * The composed sink, guarded at this point of use.
   *
   * A Spaces read and a Space placement both report and *then* answer, so a
   * sink that threw would leave the list on an answer that never arrives. The
   * repository wraps where it consumes rather than where it publishes —
   * `createObservableState` does the same with the sink it is handed — so the
   * guard is here rather than on `ComposedApp`.
   */
  const reportBreak = createNonThrowingReporter(reportObserverError);
  // What this Space's plugin surfaces claim on, and where a plugin that throws
  // is reported (ADR 0142).
  const plugins = { gate: composition.pluginGate, report: reportBreak };
  const currentSpaceId = () => currentSpace().id;
  const openingGraphId = opening?.graphId ?? null;
  const openingPresentationResourceId = opening?.presentationResourceId ?? null;
  if (openingGraphId !== null && openingPresentationResourceId !== null) {
    navigation.openPresentation(
      navigation.getState().selectedMapId,
      openingGraphId,
      openingPresentationResourceId,
    );
  } else if (openingGraphId !== null) {
    navigation.openGraph(navigation.getState().selectedMapId, openingGraphId);
  }

  const presentingWindow = composition.presenting;
  // The one place this Space listens for keys (ADR 0138): every command
  // below registers what it answers here rather than adding a listener.
  const keyDispatcher = createKeyDispatcher(window);

  function App() {
    return (
      <KeyDispatcherContext.Provider value={keyDispatcher}>
        <SpaceApp />
      </KeyDispatcherContext.Provider>
    );
  }

  function SpaceApp() {
    const [drawnClipboardFailures, setDrawnClipboardFailures] = useState<
      readonly DrawnClipboardFailure[]
    >([]);
    const reportDrawnClipboardFailures = useCallback(
      (failures: readonly DrawnClipboardFailure[]) => {
        setDrawnClipboardFailures((previous) =>
          previous.length === failures.length &&
          previous.every((failure, index) => {
            const next = failures[index];
            return (
              failure.occurrence === next?.occurrence &&
              failure.title === next.title &&
              failure.message === next.message &&
              failure.dismiss === next.dismiss
            );
          })
            ? previous
            : failures,
        );
      },
      [],
    );
    const [drawnSpaces, setDrawnSpaces] = useState<readonly OpenSpace[]>([]);
    const reportDrawnSpaces = useCallback((entries: readonly OpenSpace[]) => {
      setDrawnSpaces((previous) =>
        previous.length === entries.length &&
        previous.every((entry, index) => entry === entries[index])
          ? previous
          : entries,
      );
    }, []);
    // Exclusive work on any plugin surface holds this Space (ADR 0126, ADR 0142).
    const replacingImage = useExclusiveRunning(composition.pluginGate);
    const authoringState = useSyncExternalStore(authoring.subscribe, authoring.getState);
    const { session: sessionState, navigation: navigationState, replacementEpoch } = authoringState;
    // The address, the disclosure and the Stage's Copy link read the Map id
    // from Navigation rather than off the surface's view: Navigation owns the
    // address, and the root surface follows Navigation's selected Map, which
    // this published state copies (`map-surface.test.ts`, "answers one view
    // until the Space or the selected Map changes").
    const { selectedMapId, activeGraphId } = navigationState;
    const presenting = navigationState.mode === 'presenting';
    // The Graph being presented, which presenting always has: `null` says only
    // that Navigation is not presenting.
    const presentedGraphId = presenting ? navigationState.activeGraphId : null;
    const { spaces, active } = useOpenSpacesStanding(sessionState.working.id);
    const mountedEdits = useMountedEditsNotice();
    useEffect(() => presentingWindow.connect(), []);
    const { rehearsalNotesShown } = useSyncExternalStore(
      presentingWindow.subscribe,
      presentingWindow.getState,
    );
    const { addressedResourceId, destinationNotFound } = useAddressedResource(
      browserLocation,
      useRenderAdapter,
      continuation,
      selectedMapId,
    );
    // Placement is called before the surface's reading, which needs whether a
    // Space Resource is being created. `surface.view()` answers one view until
    // the Space or the Map id changes (`map-surface.test.ts`), so this is the
    // very view the reading carries.
    const placement = useResourcePlacement(opened, {
      map: composition.surface.view().selectedMap.map,
      presenting,
      replacementEpoch,
      reportBreak,
    });
    const activeResourceId = navigation.activeResourceId();
    // A plain render computation and deliberately not memoized: Navigation reads
    // the session's current working Space, so an Edge authored from the Resource
    // being presented is traversable at once, and nothing subscribes to the
    // array's identity.
    const moves = navigation.moves();
    const reading = useMapSurface(composition, composition.surface, {
      presenting,
      spaceOnCanvas: active,
    });
    const { view, canvasRendering, availability, editingResourceBody, setEditingChromeTitle } =
      reading;
    const { space, selectedMap, projection } = view;
    const { canvas } = canvasRendering;
    const discloseResources = useResourcesDisclosure(availability.resourcesView, {
      addressedResourceId,
      mapId: selectedMapId,
      resourcesOutsideMap: view.resourcesOutsideMap,
    });
    const { entityActions, copyProductDestination, clipboardFailure, dismissClipboardFailure } =
      useSpaceAddresses(browserLocation, space);
    const canPresentFrom = useCallback(
      (resourceId: ResourceId) => presentsFrom(space, activeGraphId, resourceId),
      [space, activeGraphId],
    );
    // Transient and read-only: no Edit, no address, nothing kept.
    const [fullViewOf, setFullViewOf] = useState<ResourceId | null>(null);
    const fullView = useMemo(() => ({ resourceId: fullViewOf, show: setFullViewOf }), [fullViewOf]);
    // Only the Space on screen presents from its canvas, and not while it is
    // already presenting: every open Space keeps its canvas mounted, and each
    // canvas answers `P` from the window.
    const presentFromCanvas = useMemo(
      () =>
        active && !presenting ? { canPresentFrom, run: presentingWindow.presentFrom } : undefined,
      [active, presenting, canPresentFrom],
    );
    const resourceRailActions = useResourceRailActions(composition, {
      space,
      map: selectedMap.map,
      entityActions,
      availability,
      editingResourceBody,
      createFromResource: placement.createFromResource,
      spaces,
    });
    useUnsettledLeaveGuard(sessionState.persistence.kind, replacingImage);
    const spaceResourceTargets = useSpaceResourceTargetTitles(spaceResources, space.resources);
    const nameOnCreation = useNameOnCreation(continuation);
    // A Space open but not on screen keeps its canvas and its traversal mounted,
    // and answers no key.
    useKeyCover('off-screen', !active);
    usePresentingKeys(presenting, presentingWindow.commands);
    const { chrome: dockChrome, onChromeContinuationLand } = useDockChrome(
      opened,
      browserLocation,
      {
        space,
        map: selectedMap.map,
        projection,
        activeGraphId,
        presenting,
        present: presentingWindow.present,
        active,
        persistence: sessionState.persistence,
        replacementEpoch,
        availability,
        onRenamingChange: setEditingChromeTitle,
        entityActions,
        spaces,
        resources: {
          outside: view.resourcesOutsideMap,
          memberships: view.membershipsOutsideMap,
          spaceTitleById: spaceResourceTargets.titleById,
          spaceSelectionNameById: spaceResourceTargets.selectionNameById,
          disclose: discloseResources,
          addressedResourceId,
          placement,
        },
        containingSpaceId: currentSpaceId,
        reportBreak,
      },
    );
    /**
     * The box the Command Dock docks to: the canvas's own element, so the twelve
     * slots are measured against the surface the Dock sits on rather than the
     * window.
     */
    const graphArea = useRef<HTMLDivElement | null>(null);
    // The same element, for the Editor Drawer, which floats over it and keeps
    // out of the Command Dock's band in it.
    const [graphAreaElement, setGraphAreaElement] = useState<HTMLDivElement | null>(null);
    const holdGraphArea = useCallback((element: HTMLDivElement | null) => {
      graphArea.current = element;
      setGraphAreaElement(element);
    }, []);
    const [docked, setDocked] = useState<DockFrame | null>(null);
    const dockInset = useCommandDockInset(graphAreaElement, docked);
    // Where this Space's surfaces draw their source editors (ADR 0192).
    const [lastTabs, setLastTabs] = useState(() => sourceTabsForSpace(replacementEpoch));
    const sourceTabs = sourceTabsForSpace(replacementEpoch, lastTabs);
    if (sourceTabs !== lastTabs) setLastTabs(sourceTabs);
    const sourceEdits = sourceTabs.drawer;
    const ownSpaceId = sessionState.working.id;
    useEffect(
      () => refreshTabNames(sourceEdits, sessionState.working.resources),
      [sourceEdits, sessionState.working.resources],
    );
    useEffect(() => {
      const unfollow = endReplacedEdits(spaces, ownSpaceId, sourceEdits);
      const unoffer = offerUnsavedDrafts(spaces, ownSpaceId, sourceEdits);
      return () => {
        try {
          unfollow?.();
        } finally {
          unoffer?.();
        }
      };
    }, [spaces, ownSpaceId, sourceEdits]);
    const [editorDrawerFrame, setEditorDrawerFrame] = useState<EditorDrawerFrame | null>(null);
    const openEdits = useSyncExternalStore(sourceEdits.subscribe, sourceEdits.edits);
    const resumeEdits = useResumeEditCommands(
      sourceEdits,
      composition.pluginGate,
      editorDrawerFrame?.element ?? null,
    );
    const sourceEditOpen = openEdits.length > 0;
    const selectedTab = useSelectedSourceEdit(openEdits);
    const editId = selectedTab?.id;
    const nodeId = selectedTab?.nodeId;
    // The Editor Drawer stays mounted while it slides out, so it counts only while an edit is open.
    const editorDrawer = useMemo(
      () => openEditorDrawer(editorDrawerFrame, editId, nodeId),
      [editorDrawerFrame, editId, nodeId],
    );
    const canvasLayer = useRef<HTMLDivElement | null>(null);
    // An attribute rather than a prop, because the React this application
    // runs on does not know `inert`.
    useLayoutEffect(() => {
      canvasLayer.current?.toggleAttribute('inert', presenting);
    }, [presenting]);
    return (
      <AppShell
        // The shell yields nothing at its end edge. The Resources list is a
        // Popover anchored to its trigger and floats over the canvas, so it
        // takes no width from it.
        notice={
          <>
            {clipboardFailure === null ? null : (
              <ShellNotice title="Link not copied" onDismiss={dismissClipboardFailure}>
                {clipboardFailure}
              </ShellNotice>
            )}
            {drawnClipboardFailures.map((failure) => (
              <ShellNotice
                key={failure.occurrence}
                title={`${failure.title}: Link not copied`}
                onDismiss={failure.dismiss}
              >
                {failure.message}
              </ShellNotice>
            ))}
            {mountedEdits.notice === 'reported' ? (
              <MountedEditsNotice onDismiss={mountedEdits.dismiss} />
            ) : null}
            <CommandNotices commandOutcomes={commandOutcomes} />
            {drawnSpaces
              .filter((entry) => entry.id !== opened.id)
              .map((entry) => (
                <DrawnSpaceNotices key={entry.id} entry={entry} />
              ))}
            {/* **The one report here with no dismissal, and it is not an
                oversight.** The others are about a press that is over, so
                putting one away changes nothing it is about. This one is about
                the address the reader is *on*: clearing it is what asks for the
                stale location to be corrected (`browser-location.ts`), so a
                dismissal would be a move dressed as an acknowledgement. It is
                answered by the first move the reader makes — including opening
                a Resource on the canvas, which the notice never covers. */}
            {destinationNotFound ? (
              <Alert variant="destructive">
                <AlertIcon />
                <AlertTitle>Destination not found</AlertTitle>
                <AlertDescription>
                  The requested address does not exist in this Space.
                </AlertDescription>
              </Alert>
            ) : null}
          </>
        }
      >
        <ChromeContinuation
          continuation={continuation}
          within={graphArea}
          chromeRenameReady={availability.chromeTitleEdit}
          onLand={onChromeContinuationLand}
        />
        {/* **How this Space's last commit went, for a test rather than a reader.**
            The Command Dock draws nothing at all while saving is working — a
            commit settles faster than a cue can be read, so a permanent slot
            reporting the expected outcome is a slot spent on nothing — and that
            decision is the surface's. This is not a cue: it is hidden, and what
            it carries is the revision, which is the *Space's* rather than any
            surface's. It sits beside the canvas for exactly that reason. */}
        <span
          hidden
          aria-hidden="true"
          data-testid="persistence-status"
          data-persistence-state={sessionState.persistence.kind}
          data-revision={String(sessionState.acknowledgedRevision)}
        >
          {sessionState.persistence.kind === 'settled'
            ? 'Persisted'
            : sessionState.persistence.kind}
        </span>
        {active ? <ArmedDeleteConfirmation deleteConfirmation={deleteConfirmation} /> : null}
        {active
          ? drawnSpaces
              .filter((entry) => entry.id !== opened.id)
              .map((entry) => (
                <ArmedDeleteConfirmation
                  key={entry.id}
                  deleteConfirmation={entry.app.deleteConfirmation}
                />
              ))
          : null}
        {/* One child, not a row: the Resources list portals over this rather than
            sitting beside it, so a toggle that says nothing about the Map no
            longer re-flows the canvas and re-measures every Resource on it. */}
        <SourceEditorDrawerProvider store={sourceEdits} resume={resumeEdits}>
          <div
            ref={holdGraphArea}
            className="graph-area size-full min-w-0"
            style={resourceSizeVars}
          >
            {/* **The Space's one command surface, over the canvas rather than
              beside it** (ADR 0082). It docks to this element: the twelve slots
              are its edges and stops, and every measurement the drag makes is
              relative to it — which is why the frame is a prop rather than
              something the Dock reaches upward through the DOM to find.

              Inside the graph area and not the shell, so the surface a reader
              moves it around is the paper they are working on. It takes no
              layout space from that paper: it is absolutely positioned, and
              `.graph-area` is already the positioned box it resolves against. */}
            {dockChrome === null ? null : (
              <CommandDock
                chrome={dockChrome}
                container={graphArea}
                initialEdge="top"
                onDocked={setDocked}
              />
            )}
            {/* The canvas layer. Inert while presenting, so nothing on it is
              reachable, focusable or announced behind the Stage (ADR 0123);
              it stays mounted, so leaving presenting finds it as it was. */}
            <div ref={canvasLayer} className="size-full">
              {canvas.kind === 'failure' ? (
                <PlacementFailure error={canvas.error} />
              ) : (
                // Keyed on the replacement epoch: React Flow's store holds a drag in
                // flight, and the canvas stays mounted while placement is pending,
                // so only a new store ends a drag begun in the replaced Space.
                <ReactFlowProvider key={replacementEpoch}>
                  {canvas.kind === 'placeholder' ? <PlacementPending /> : null}
                  {/* Inside the provider and outside the canvas: it reads React
                    Flow's viewport for controls that live in the toolbar and in
                    the panes over the graph. */}
                  <CanvasCentre report={placement.reportVisibleCentre} />
                  {/* The canvas half of where an Edit continues. Inside the
                    provider because `reveal` moves the camera and because an Edge
                    subject becomes an element only through the projection React
                    Flow is drawing. Its chrome half is mounted at the root, since
                    this subtree is conditional on there being Resources at all. */}
                  <CanvasContinuation
                    continuation={continuation}
                    onSelectResource={canvasRendering.selectResource}
                    onSelectEdge={canvasRendering.selectEdge}
                  />
                  <SpaceCanvas
                    // Keyed on the replacement epoch, so accepting the stored Space
                    // takes the canvas's local editing state with it. The render
                    // adapter already drops the projection and drag bookkeeping, but
                    // an open title editor is the graph's own: it names a Resource from
                    // a Space that is gone, and its raised invalid guard would go on
                    // swallowing clicks in the one that replaced it.
                    key={replacementEpoch}
                    editorDrawer={editorDrawer}
                    surface={composition.surface}
                    reading={reading}
                    placement={placement}
                    onDrawnClipboardFailuresChange={reportDrawnClipboardFailures}
                    onDrawnSpacesChange={reportDrawnSpaces}
                    commandOutcomes={commandOutcomes}
                    deleteConfirmation={deleteConfirmation}
                    plugins={plugins}
                    nameOnCreation={nameOnCreation}
                    spaceSession={spaceSession}
                    spaceResourceTargets={spaceResourceTargets.targets}
                    resourceEntityActions={resourceRailActions}
                    presentFrom={presentFromCanvas}
                    fullView={fullView}
                  />
                </ReactFlowProvider>
              )}
            </div>

            {presentedGraphId !== null && activeResourceId !== null && (
              <PresentingStage
                space={space}
                mapId={selectedMapId}
                graphId={presentedGraphId}
                resourceId={activeResourceId}
                onPluginFailure={plugins.report}
                replacementEpoch={replacementEpoch}
                moves={moves}
                canRetreat={canRetreat(navigationState)}
                onSelectBranch={presentingWindow.commands.selectBranch}
                onAdvance={presentingWindow.commands.advance}
                onRetreat={presentingWindow.commands.retreat}
                onExit={presentingWindow.commands.exitPresenting}
                onOpenNotes={presentingWindow.commands.openNotes}
                notesShown={rehearsalNotesShown}
                onToggleNotes={presentingWindow.commands.toggleNotes}
                onCopyLink={() => {
                  // `void`: presenting chrome's Copy link is a plain button with
                  // no label to swap, so it has nothing to do with the outcome
                  // beyond the alert `copyProductDestination` already renders.
                  void copyProductDestination({
                    kind: 'presentation',
                    spaceId: space.id,
                    mapId: selectedMapId,
                    graphId: presentedGraphId,
                    resourceId: activeResourceId,
                  });
                }}
              />
            )}
            <ShortcutSheet presenting={presenting} editing={sourceEditOpen} />
          </div>
          <SourceEditDrawer
            onFrame={setEditorDrawerFrame}
            store={sourceEdits}
            container={graphAreaElement}
            inset={dockInset}
          />
        </SourceEditorDrawerProvider>
      </AppShell>
    );
  }

  // One composition for the lifetime of the opened Space. Accepting the stored
  // Space replaces the working state through Authoring rather than mounting a
  // second app over the same session, so nothing here is ever handed back;
  // `authoring.dispose` remains the seam that would release it if that changed.
  return App;
};
