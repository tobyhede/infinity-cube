import {
  canvasTitleState,
  setCanvasTitleResource,
  type CanvasTitleState,
} from './canvas-title-state';
import type { Continuation } from './continuation';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { MapId, ResourceId } from '@project/core';
import { titleCompletion } from './resource-title-completion';
import type { ObserverErrorReporter, SpaceSession } from '@project/persistence';
import type { ResourceFlowNode } from '@project/react-flow-adapter';
import { usePluginAssets, type EntityActionGroup } from '@project/ui';
import type { AuthoringAvailability } from './authoring-availability';
import { authoringRefusalMessage } from './authoring-refusal';
import type { ResourceResize } from './render-adapter';
import type { SurfaceAuthoring } from './space-authoring';
import { useOpenSpaces } from './open-spaces-context';
import type { CommandOutcomes } from './command-outcomes';
import type { DeleteConfirmation } from './delete-confirmation';
import { NO_SPACE_RESOURCE_TARGETS, type SpaceResourceTargets } from './space-resource-targets';
import {
  applyResourceDataPatch,
  resourceBorderHandler,
  decoratePluginSurface,
  decorateSharedResourceNode,
  type PluginSurfaceDecorationContext,
} from './canvas-resource-decoration';
import { decorateEmbedCommands, type EmbedCommandsContext } from './embed-commands';
import type { ClaimChain, DrawingKey, Embedding } from './plugin-host/claim-chain';
import type { PluginHost } from './plugin-host/plugin-commits';
import type { PluginGate } from './plugin-host/plugin-gate';
import { usePluginGate } from './plugin-host/plugin-gate-context';
import type { MapEmbedEntry } from './map-embedding/map-embeddings';
import type { MapEmbedding } from './map-embedding/map-embedding';
import { useMapEmbedding } from './map-embedding/map-embedding-view';

const NO_SUBSCRIPTION = () => () => undefined;
const NONE_EMBEDDED: ReadonlyMap<string, MapEmbedEntry> = new Map();
const NO_MAP_EMBEDS = () => NONE_EMBEDDED;
/** Off a canvas: nothing is said about an embedding, and no rail is editing. */
const NO_NOTICES: ReadonlyMap<string, string> = new Map();
const NO_RAIL_EDITING: ReadonlySet<string> = new Set();

/** What this canvas's plugin surfaces claim on, and where what they throw is reported. */
export interface CanvasPlugins {
  /** The composition's gate, which its Authoring asks at `complete` (ADR 0142). */
  readonly gate: PluginGate;
  readonly report: ObserverErrorReporter;
  /**
   * The drawings whose Map embedding this canvas is drawn inside, outermost
   * first, so a Claim here nests under one they hold. Absent on a canvas drawn
   * in no embedding.
   */
  readonly embeddedIn?: Embedding | undefined;
  /** The Space Resource's Title every Resource this canvas draws is named under (UI-55). */
  readonly within?: (() => string | undefined) | undefined;
}

const reportPluginFailureToConsole: ObserverErrorReporter = (error) =>
  console.error('A Resource plugin failed', error);

export interface CanvasResourceAuthoringInput {
  readonly mapId?: MapId | undefined;
  readonly continuation: Continuation;
  /**
   * The composition's gate and reporter. Absent, the page's gate (or one of
   * this canvas's own, as in a story) and the console.
   */
  readonly plugins?: CanvasPlugins | undefined;
  /** This canvas Space's outcomes; target rails resolve their target's composition. */
  readonly commandOutcomes?: CommandOutcomes | undefined;
  /** This canvas Space's confirmation; target rails use the target's confirmation. */
  readonly deleteConfirmation?: DeleteConfirmation;
  readonly nodes: readonly ResourceFlowNode[];
  /**
   * What may be authored right now, answered once for the whole application:
   * every control drawn on a Resource is `authorOnCanvas`.
   */
  readonly availability: AuthoringAvailability;
  readonly nameOnCreation: string | null;
  readonly authoring: Pick<SurfaceAuthoring, 'complete' | 'getState'>;
  readonly spaceSession: SpaceSession;
  readonly resourceResize: ResourceResize;
  readonly onSelectResource: (resourceId: ResourceId) => void;
  readonly onBodyEditingChange?: ((editing: boolean) => void) | undefined;
  readonly onTitleEditingChange?: ((editing: boolean) => void) | undefined;
  /**
   * What each referenced Space offers a Space Resource to select, keyed by target.
   *
   * Absent, or missing an entry, means the target has not been read yet — the
   * Resource still draws, without the rail an Open one carries (ADR 0068).
   */
  readonly spaceResourceTargets?: SpaceResourceTargets | undefined;
  /**
   * What commands each Resource on this canvas offers, asked one Resource at a time.
   *
   * A function rather than a built list, for the reason the Space's command
   * surface takes one: what a command *is* — the address it copies, the Edit it
   * runs — belongs to the composition that owns both, while this module knows
   * only which Resources are on the canvas and which of them may be authored.
   *
   * Absent leaves every Resource exactly as it was, which is what a read-only or
   * embedded canvas wants: a Resource drawn where none of these commands can run
   * offers no menu rather than one that refuses.
   */
  readonly resourceEntityActions?:
    ((resourceId: ResourceId) => readonly EntityActionGroup[]) | undefined;
  /**
   * The Map embedding of the canvas this composition draws on; absent, the
   * one the canvas around it provides.
   */
  readonly mapEmbedding?: MapEmbedding | undefined;
}

export interface CanvasResourceAuthoring {
  readonly nodes: ResourceFlowNode[];
  readonly bodyEditing: boolean;
  readonly titleEditing: boolean;
  readonly beginTitleEditing: (resourceId: string) => void;
}

/**
 * The complete canvas-local Resource interaction: caret ownership, Open/Edit
 * composition, completion translation and the operations projected onto each
 * Resource. Space Authoring remains authoritative for every completed Edit.
 */
/** Whether a held Claim is on a plugin's own body, not lent to a Map it draws. */
export function editingPluginBody(
  chain: ClaimChain,
  lent: ReadonlySet<DrawingKey>,
  sources: ReadonlyMap<DrawingKey, true> = new Map(),
): boolean {
  return chain.holders.some((held) => {
    const drawing = held.at(-1);
    return drawing !== undefined && !lent.has(drawing.key) && !sources.has(drawing.key);
  });
}

export function useCanvasResourceAuthoring({
  mapId,
  continuation,
  commandOutcomes,
  deleteConfirmation,
  nodes,
  availability,
  nameOnCreation,
  authoring,
  spaceSession,
  resourceResize,
  onSelectResource,
  onBodyEditingChange,
  onTitleEditingChange,
  spaceResourceTargets = NO_SPACE_RESOURCE_TARGETS,
  resourceEntityActions,
  plugins,
  mapEmbedding: ownMapEmbedding,
}: CanvasResourceAuthoringInput): CanvasResourceAuthoring {
  const spaces = useOpenSpaces();
  const [lastTitle, setLastTitle] = useState<CanvasTitleState>({
    editingResource: null,
    authoringEnabled: availability.authorOnCanvas,
    lastCreated: nameOnCreation,
  });
  /**
   * Where a plugin surface's commits go (ADR 0142): this canvas's Edits, each
   * answering how it settled, withdrawn by the application's one gate and by
   * the Space being replaced. Source editors own keystrokes inside the editor only (ADR 0199).
   */
  const pageGate = usePluginGate();
  const pluginGate = plugins?.gate ?? pageGate;
  const reportPluginFailure = plugins?.report ?? reportPluginFailureToConsole;
  // Read so every plugin surface is decorated again when a Claim is taken or
  // exclusive work begins or ends, and offers only what is not withdrawn.
  const claimChain = useSyncExternalStore(pluginGate.subscribe, pluginGate.getState);
  // And again when a parked source edit ends, which may give an Open Space
  // Resource back its Close while the selected edit stays (ADR 0193).
  const parkedEdits = useSyncExternalStore(pluginGate.subscribe, pluginGate.parked);
  // The application's asset store, which a surface stores and picks through
  // only where it offers commits, and only while they are not withdrawn.
  const pluginAssets = usePluginAssets();
  // A Claim passed to a Map embedding authors that Map, not the plugin's own
  // rect, so it withdraws nothing a plugin's edit does.
  const lent = useSyncExternalStore(pluginGate.subscribe, pluginGate.lent);
  const bodyEditing = editingPluginBody(claimChain, lent, pluginGate.sourceEdits());
  const nextTitle = canvasTitleState(
    lastTitle,
    availability.authorOnCanvas,
    nameOnCreation,
    bodyEditing,
  );
  if (nextTitle !== lastTitle) setLastTitle(nextTitle);
  const editingTitleResourceId = nextTitle.editingResource;

  // The Map embedding of the canvas this draws on, which a Space Resource's
  // host chooser writes a choice through (ADR 0142), and which keeps what the
  // canvas says about each embedding, and its rail editing, while it stands.
  const providedMapEmbedding = useMapEmbedding();
  const mapEmbedding = ownMapEmbedding ?? providedMapEmbedding;
  const mapEmbeds = useSyncExternalStore(
    mapEmbedding?.embeddings.subscribe ?? NO_SUBSCRIPTION,
    mapEmbedding?.embeddings.getState ?? NO_MAP_EMBEDS,
  );
  // Each read on its own, so a framing draft published on every pan move does
  // not draw this composition again.
  const contextNotices = useSyncExternalStore(
    mapEmbedding?.subscribe ?? NO_SUBSCRIPTION,
    () => mapEmbedding?.getState().notices ?? NO_NOTICES,
  );
  const railEditing = useSyncExternalStore(
    mapEmbedding?.subscribe ?? NO_SUBSCRIPTION,
    () => mapEmbedding?.getState().railEditing ?? NO_RAIL_EDITING,
  );
  const contextEditing = nodes.some((node) => railEditing.has(node.id));

  useEffect(() => {
    onBodyEditingChange?.(bodyEditing);
  }, [bodyEditing, onBodyEditingChange]);
  useEffect(() => {
    onTitleEditingChange?.(editingTitleResourceId !== null || contextEditing);
    // Returning the Space chrome on unmount is the whole of the safety net,
    // and it is narrower than "a Map change remounts the canvas" would
    // suggest. Only a Map move that drops the projection unmounts this
    // canvas; a move made *through* a completed Edit installs the next
    // projection instead, so the canvas stays mounted and the caret with it —
    // even where the Resource it names has left `nodes`, since the caret is keyed
    // by Resource id and nothing here watches them. So a surface that moves the
    // Map that way withdraws itself while the caret is held rather than
    // relying on this, and what remains here is the unmount case: a canvas that
    // goes away must not leave the chrome withdrawn against an editor no
    // callback will ever settle.
    return () => onTitleEditingChange?.(false);
  }, [editingTitleResourceId, contextEditing, onTitleEditingChange]);

  const pluginHost = useMemo(
    (): PluginHost => ({
      gate: pluginGate,
      mapId,
      claims: claimChain,
      parked: parkedEdits,
      replacementEpoch: () => authoring.getState().replacementEpoch,
      complete: (completion, settle) => authoring.complete(completion, settle),
      report: reportPluginFailure,
      document: (resourceId) =>
        spaceSession.getState().working.resources.find(({ id }) => id === resourceId)?.document,
      assets: { store: pluginAssets.store, pick: pluginAssets.pick },
      embeddedIn: plugins?.embeddedIn,
      within: plugins?.within,
    }),
    [
      authoring,
      pluginGate,
      mapId,
      reportPluginFailure,
      claimChain,
      parkedEdits,
      spaceSession,
      pluginAssets,
      plugins?.embeddedIn,
      plugins?.within,
    ],
  );

  const completeResourceTitle = useCallback(
    (resourceIdInput: string, title: string): string | null => {
      const planned = titleCompletion(
        resourceIdInput,
        title,
        spaceSession.getState().working.resources,
      );
      if (planned.kind === 'invalid') return planned.message;
      const result = authoring.complete(planned.completion);
      return authoringRefusalMessage(result);
    },
    [authoring, spaceSession],
  );

  const changeBorder = useMemo(
    () => resourceBorderHandler(authoring, commandOutcomes),
    [authoring, commandOutcomes],
  );

  const beginTitleEditing = useCallback((resourceId: string) => {
    setLastTitle((last) => setCanvasTitleResource(last, resourceId));
  }, []);
  const getWorking = useCallback(() => spaceSession.getState().working, [spaceSession]);
  const working = useSyncExternalStore(spaceSession.subscribe, getWorking);
  const editableResourceIdsKey = working.resources.map((resource) => resource.id).join();
  /* eslint-disable react-hooks/exhaustive-deps -- membership key, not snapshot identity */
  const editableResourceIds = useMemo(
    () => new Set(working.resources.map((resource) => resource.id)),
    [editableResourceIdsKey],
  );
  /* eslint-enable react-hooks/exhaustive-deps */
  const clearCaret = useCallback(() => {
    setLastTitle((last) => setCanvasTitleResource(last, null));
  }, []);
  const onContextEditingChange = useCallback(
    (nodeId: string, editing: boolean) => {
      mapEmbedding?.setRailEditing(nodeId, editing);
    },
    [mapEmbedding],
  );
  const onContextReport = useCallback(
    (nodeId: string, message: string | null, lifetime: symbol) => {
      mapEmbedding?.setNotice(nodeId, message, lifetime);
    },
    [mapEmbedding],
  );

  const sharedContext = useMemo(
    () => ({
      authorOnCanvas: availability.authorOnCanvas,
      bodyEditing,
      editableResourceIds,
      beginTitleEditing,
      onSelectResource,
      resourceResize,
      editingTitleResourceId,
      completeResourceTitle,
      completeResourceBorder: changeBorder,
      clearCaret,
      resourceEntityActions,
    }),
    [
      availability.authorOnCanvas,
      bodyEditing,
      editableResourceIds,
      beginTitleEditing,
      onSelectResource,
      resourceResize,
      editingTitleResourceId,
      completeResourceTitle,
      changeBorder,
      clearCaret,
      resourceEntityActions,
    ],
  );
  const withShared = useMemo(
    () =>
      nodes.map((node) =>
        applyResourceDataPatch(node, decorateSharedResourceNode(node, sharedContext)),
      ),
    [nodes, sharedContext],
  );
  const besideNestedEdit =
    availability.authorInEmbeddedMap &&
    !pluginHost.embeddedIn?.length &&
    pluginGate.editingSource();
  const surfaceContext = useMemo(
    (): PluginSurfaceDecorationContext => ({
      authorOnCanvas: availability.authorOnCanvas,
      embeddedMapEdit: availability.embeddedMapEdit,
      besideNestedEdit,
      editableResourceIds,
      pluginHost,
    }),
    [
      availability.authorOnCanvas,
      availability.embeddedMapEdit,
      besideNestedEdit,
      editableResourceIds,
      pluginHost,
    ],
  );
  const kindDecorated = useMemo(
    () => withShared.map((node) => decoratePluginSurface(node, surfaceContext)),
    [withShared, surfaceContext],
  );
  // The commands of each Space a Resource embeds, read from what its plugin
  // passed `Embed`, whatever the kind (ADR 0142).
  const embedContext = useMemo(
    (): EmbedCommandsContext => ({
      authorOnCanvas: availability.authorOnCanvas,
      editableResourceIds,
      continuation,
      containingSpaceId: working.id,
      spaceResourceTargets,
      spaces,
      commandOutcomes,
      deleteConfirmation,
      protectedBy: pluginGate.protectedBy,
      mapEmbeds,
      contextNotices,
      onContextEditingChange,
      onContextReport,
    }),
    [
      availability.authorOnCanvas,
      editableResourceIds,
      continuation,
      working.id,
      spaceResourceTargets,
      spaces,
      commandOutcomes,
      deleteConfirmation,
      pluginGate.protectedBy,
      mapEmbeds,
      contextNotices,
      onContextEditingChange,
      onContextReport,
    ],
  );
  const decoratedNodes = useMemo(
    () => kindDecorated.map((node) => decorateEmbedCommands(node, embedContext)),
    [kindDecorated, embedContext],
  );

  return {
    nodes: decoratedNodes,
    bodyEditing,
    titleEditing: editingTitleResourceId !== null || contextEditing,
    beginTitleEditing,
  };
}
