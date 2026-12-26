import { canvasElement } from './canvas-element';
import { occurrenceElements } from './occurrence-elements';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  useReactFlow,
  useStoreApi,
  type Edge,
  type EdgeMouseHandler,
  type EdgeTypes,
  type IsValidConnection,
  type OnConnect,
  type OnConnectEnd,
  type OnConnectStart,
  type XYPosition,
} from '@xyflow/react';
import type { Resource, ResourceId, Graph, GraphId, MapPosition } from '@project/core';
import { uuidSchema } from '@project/core';
import type { ResourceFlowNode } from '@project/react-flow-adapter';
import {
  ConnectionEndEligibilityContext,
  ConnectionTargetProximityProvider,
  ROUTED_EDGE_TYPE,
} from '@project/react-flow-adapter';
import { activeEdgeDraft, edgeControlState } from './edge-control-state';
import { decorateEdgeFacts, edgeGraphTitles, edgeResourceTitles } from './edge-decoration';
import { describeAuthoringRefusal } from './authoring-refusal';
import { edgeGestureAction } from './edge-authoring';
import type { ElementDropTarget, EdgeAuthoring, EdgeCaretTarget } from './edge-authoring';
import {
  edgeDraftConnection,
  edgeKeyModifier,
  refuseSelectionWhileConnecting,
  runDuringEdgeDrag,
  edgePointerModifier,
  edgeReleaseDrop,
  edgeReleasePointer,
} from './edge-gesture-action';
import type { CanvasSelection, EdgeSubject } from './render-adapter';
import { AuthorableEdge } from './components/AuthorableEdge';
import {
  EdgeAuthoringContext,
  type EdgeAuthoringCommands,
} from './components/edge-authoring-context';
import { NewResourcePreview } from './components/NewResourcePreview';

/**
 * Edge Authoring's React interface: everything `SpaceCanvas` needs to mount the
 * Edge lifecycle, and nothing it needs to understand.
 *
 * `SpaceCanvas` passes `reactFlowProps` explicitly rather than spreading it, so
 * no property order can silently replace a handler this module owns.
 */
/**
 * The keys that add a Resource to the selection on a click. One array for the
 * life of the module: React Flow keys its document listener on this value.
 */
const MULTI_SELECTION_KEYS: string[] = ['Shift', 'Meta', 'Control'];

export interface EdgeOwnedReactFlowProps {
  readonly onConnect: OnConnect;
  readonly onConnectStart: OnConnectStart;
  readonly onConnectEnd: OnConnectEnd;
  readonly isValidConnection: IsValidConnection;
  readonly onMouseMove: (event: ReactMouseEvent<HTMLDivElement>) => void;
  /** Hover on an Edge's line reveals its commands. */
  readonly onEdgeMouseEnter: EdgeMouseHandler;
  readonly onEdgeMouseLeave: EdgeMouseHandler;
  /** An Edge's ends cannot be moved; changing one is Delete and draw again. */
  readonly edgesReconnectable: false;
  /** Focusability is per-Edge: only the Active Graph's Edges are tab stops. */
  readonly edgesFocusable: false;
  /** The app owns deletion; React Flow must install no document listener. */
  readonly deleteKeyCode: null;
  /**
   * Several Resources are selected together by Shift, Cmd or Ctrl and a click,
   * or by Shift and a drag on the canvas, which draws React Flow's selection
   * box; a plain drag still pans. An Edge is still selected alone.
   */
  readonly multiSelectionKeyCode: typeof MULTI_SELECTION_KEYS;
  readonly selectionKeyCode: 'Shift';
  readonly selectionOnDrag: false;
}

export interface EdgeAuthoringSurface {
  readonly commands: EdgeAuthoringCommands;
  readonly edges: Edge[];
  readonly edgeTypes: EdgeTypes;
  readonly reactFlowProps: EdgeOwnedReactFlowProps;
  /** Drawn inside the flow: the empty-drop preview and pointer-refusal announcement. */
  readonly layer: ReactNode;
  /**
   * Wrap the mounted flow so each authorable Edge can read its commands.
   *
   * React Flow renders Edges itself, as a sibling of the children it is given —
   * so the context has to sit *outside* `<ReactFlow>` rather than inside
   * `layer`, and this is what puts it there without `SpaceCanvas` learning that
   * a context exists.
   */
  readonly provide: (children: ReactNode) => ReactNode;
  /** Ask to delete the Edge selected when the command runs. */
  readonly deleteSelectedEdge: () => void;
}

export interface EdgeAuthoringInput {
  readonly commandsByEdge?: ReadonlyMap<string, EdgeAuthoringCommands>;
  readonly resourceNodeId?: (resourceId: ResourceId) => string;
  readonly authoring: EdgeAuthoring;
  /** The projection the canvas is drawing, so a decoration cannot outrun it. */
  readonly edges: readonly Edge[];
  /** The next projection, merged into the live nodes by a completed connection. */
  readonly projectedNodes: readonly ResourceFlowNode[] | null;
  readonly selection: CanvasSelection;
  readonly activeGraphId: GraphId | null;
  readonly graphs: readonly Graph[];
  /** The Resources this Map places — what a picker may offer. */
  readonly placedResources: readonly Resource[];
  readonly newResourceTitle: string;
  /**
   * Edge authoring is withdrawn before a placement resolves, while this canvas
   * is not the one being authored, while a chrome title edit or an embedded
   * edit is running, and while presenting — the terms `authorOnCanvas`
   * carries, and the canvas passes one value to it and to the Resource
   * controls alike; see `authoring-availability.ts`'s `authorOnCanvas`.
   *
   * The chrome rename withdraws it although it is inline and not modal at all —
   * no backdrop, no focus trap, the canvas fully
   * reachable behind it — and it withdraws this lifecycle because a second
   * authoring surface must not start over a live one.
   *
   * Placement readiness is separate from Map existence because the
   * positioned strategy resolves asynchronously.
   */
  readonly enabled: boolean;
  readonly onSelectEdge: (subject: EdgeSubject) => void;
  /**
   * Extra seeking-end eligibility, for a connect that is not this canvas's
   * Active Graph — a Space Resource in Edit writing the Graph it is showing.
   */
  readonly mayOfferAlso?: (resourceId: ResourceId) => boolean;
  /** How a Map drawn inside the canvas reads the canvas's pointer events; the canvas's own by default. */
  readonly drawing?: EdgeDrawing;
}

/**
 * How one drawing reads the gestures the canvas's React Flow reports: which of
 * its Resources a node is, where a canvas point lies on its Map, and what the
 * pointer is over to it (ADR 0112).
 */
export interface EdgeDrawing {
  /** The Resource a canvas node draws in this drawing, or `undefined` for a node it does not draw. */
  readonly resourceOf: (nodeId: string) => ResourceId | undefined;
  /** A canvas point, on this drawing's Map. */
  readonly toMap: (point: XYPosition) => MapPosition;
  /** What the element under a canvas point is, to this drawing. */
  readonly dropTargetOf: (element: Element | null, point: XYPosition) => ElementDropTarget;
  /** How large this drawing draws a Resource, for the empty-drop preview. */
  readonly previewScale: number;
}

const EDGE_TYPES: EdgeTypes = { [ROUTED_EDGE_TYPE]: AuthorableEdge };

const resourceOfCanvasNode = (nodeId: string): ResourceId | undefined => {
  const parsed = uuidSchema.safeParse(nodeId);
  return parsed.success ? parsed.data : undefined;
};

/** The canvas's own Map: nodes are its Resources, and its points are already Map points. */
const CANVAS_DRAWING: EdgeDrawing = {
  resourceOf: resourceOfCanvasNode,
  toMap: (point) => point,
  dropTargetOf: (element) => elementDropTargetOf(element),
  previewScale: 1,
};

/**
 * Which `ElementDropTarget` the element under the pointer is. Both class names
 * are React Flow's published theming API.
 *
 * React Flow's own `connectionState.isValid` does not answer this: it is `null`
 * — falsy — whenever no handle is in range, which is exactly what a release over
 * the toolbar produces. The canonical add-node-on-edge-drop example would author
 * a Resource there too.
 */
function elementDropTargetOf(target: EventTarget | null): ElementDropTarget {
  if (!(target instanceof Element)) return 'off-canvas';
  if (target.closest('.react-flow__renderer') === null) return 'off-canvas';
  return target.closest('.react-flow__node') === null ? 'empty-canvas' : 'resource';
}

/**
 * An Edge's toolbar, found from the flow: the chrome is portalled into React
 * Flow's label layer, not inside the Edge.
 */
const toolbarOf = (from: Element, edgeId: string): Element | null =>
  from
    .closest('.react-flow')
    ?.querySelector(`[data-edge-toolbar-for="${edgeId}"] [role="toolbar"]`) ?? null;

/**
 * How long an Edge's commands outlast the pointer, so crossing the gap from the
 * line to the toolbar does not hide them.
 */
const HOVER_RELEASE_MS = 150;

function selectFocusedEdge(
  subject: EdgeSubject | null,
  select: (subject: EdgeSubject) => void,
): void {
  if (subject !== null) select(subject);
}

export function useEdgeAuthoring({
  authoring,
  edges,
  projectedNodes,
  selection,
  activeGraphId,
  graphs,
  placedResources,
  newResourceTitle,
  enabled,
  onSelectEdge,
  mayOfferAlso,
  commandsByEdge,
  resourceNodeId,
  drawing = CANVAS_DRAWING,
}: EdgeAuthoringInput): EdgeAuthoringSurface {
  const state = useSyncExternalStore(authoring.subscribe, authoring.getState);
  const { screenToFlowPosition, getEdges } = useReactFlow();
  const flowStore = useStoreApi();
  const connecting = useRef(false);
  const [modifierHeld, setModifierHeld] = useState(false);
  // Where the pointer is, not the point it is at: React bails out of an
  // unchanged state write, so a pointer moving across empty canvas does not
  // re-render the flow per frame.
  const [pointerOver, setPointerOver] = useState<ElementDropTarget>('off-canvas');

  // The latest projection and module, read by stable callbacks. React Flow warns
  // that handler identities changing per render can drive it into a re-render
  // loop, and a connection handler closing over the projection is rebuilt by
  // every frame of a drag.
  //
  // Written after commit rather than during render, which is safe here because
  // every reader is a browser event: a pointer release or a key press arrives
  // from the event loop, always after the render that produced the value it
  // needs.
  const latest = useRef({
    projectedNodes,
    authoring,
    mayOfferAlso,
    edges,
    resourceNodeId,
    drawing,
  });
  useEffect(() => {
    latest.current = { projectedNodes, authoring, mayOfferAlso, edges, resourceNodeId, drawing };
  });

  const endConnectionDrag = useCallback(() => {
    connecting.current = false;
    latest.current.authoring.endPointerDrag();
    setModifierHeld(false);
    setPointerOver('off-canvas');
  }, []);

  // Whether a selection is refused is `refuseSelectionWhileConnecting`'s to say.
  useEffect(() => {
    const refuseSelection = (event: Event) => {
      refuseSelectionWhileConnecting(connecting.current, event);
    };
    const cancel = () => {
      runDuringEdgeDrag(connecting.current, () => {
        endConnectionDrag();
        flowStore.getState().cancelConnection();
      });
    };
    document.addEventListener('touchcancel', cancel, true);
    document.addEventListener('pointercancel', cancel, true);
    window.addEventListener('blur', cancel);
    document.addEventListener('selectstart', refuseSelection, true);
    return () => {
      document.removeEventListener('touchcancel', cancel, true);
      document.removeEventListener('pointercancel', cancel, true);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('selectstart', refuseSelection, true);
    };
  }, [endConnectionDrag, flowStore]);

  useEffect(() => {
    const updateModifier = (event: KeyboardEvent) => {
      const modifier = edgeKeyModifier(connecting.current, event.key, event.type);
      if (modifier !== null) setModifierHeld(modifier);
    };
    window.addEventListener('keydown', updateModifier);
    window.addEventListener('keyup', updateModifier);
    return () => {
      window.removeEventListener('keydown', updateModifier);
      window.removeEventListener('keyup', updateModifier);
    };
  }, []);

  const acceptsEmptyDrop = useCallback((from: string): boolean => {
    const source = latest.current.drawing.resourceOf(from);
    // React Flow knows node ids as plain strings and asks per pointer frame.
    // An id that names no Resource of this drawing is not a connection to
    // accept — answering false is the honest reading, and a throw mid-drag the
    // wrong one.
    return (
      source !== undefined &&
      latest.current.authoring.accepts({ kind: 'create-and-connect', from: source })
    );
  }, []);

  /**
   * Whether releasing the seeking end on this Resource may be offered.
   *
   * Feeds `ResourceNode`'s reveal and `isConnectableEnd` so a refused target stays
   * invisible and unsnappable for the whole drag, matching `isValidConnection`
   * rather than lighting every Resource and only failing at release.
   */
  const mayOfferConnectionEnd = useCallback((resourceId: ResourceId): boolean => {
    if (latest.current.mayOfferAlso?.(resourceId) === true) return true;
    const { draft } = latest.current.authoring.getState();
    const action = edgeDraftConnection(draft, resourceId);
    return action !== null && latest.current.authoring.accepts(action);
  }, []);

  /** Whether the drag currently under the pointer may be released here. */
  const isValidConnection = useCallback<IsValidConnection>((connection) => {
    const drawing = latest.current.drawing;
    const action = edgeGestureAction(
      drawing.resourceOf(connection.source),
      drawing.resourceOf(connection.target),
    );
    return action !== null && latest.current.authoring.accepts(action);
  }, []);

  const handleConnectStart = useCallback<OnConnectStart>((event, params) => {
    connecting.current = true;
    setPointerOver('off-canvas');
    setModifierHeld('altKey' in event && event.altKey);
    const from = latest.current.drawing.resourceOf(params.nodeId ?? '');
    if (from !== undefined) latest.current.authoring.beginPointerConnect(from);
  }, []);

  const handleConnect = useCallback<OnConnect>((connection) => {
    runDuringEdgeDrag(connecting.current, () => {
      const drawing = latest.current.drawing;
      const action = edgeGestureAction(
        drawing.resourceOf(connection.source),
        drawing.resourceOf(connection.target),
      );
      if (action === null) return;
      latest.current.authoring.connect(action.from, action.to, latest.current.projectedNodes);
    });
  }, []);

  const handleConnectEnd = useCallback<OnConnectEnd>(
    (event, connection) => {
      runDuringEdgeDrag(connecting.current, () => {
        const { drawing: reading } = latest.current;
        const release = edgeReleasePointer(connection.fromNode?.id ?? null, event);
        if (release !== null) {
          const point = screenToFlowPosition(release.point);
          const drop = edgeReleaseDrop(
            release,
            {
              point: reading.toMap(point),
              connectionTarget: connection.toNode !== null,
              // Resolved at release rather than from the element where the event started.
              element: reading.dropTargetOf(
                document.elementFromPoint(release.point.x, release.point.y),
                point,
              ),
            },
            acceptsEmptyDrop,
          );
          if (drop !== null) {
            const from = reading.resourceOf(drop.sourceId);
            if (from !== undefined) {
              latest.current.authoring.createConnectedResource(
                from,
                drop.position,
                latest.current.projectedNodes,
              );
            }
          }
        }
        // The Resource a completed connection reached is published as a continuation
        // rather than selected here: selecting during the release would be undone
        // by the selection changes the release itself produces. The spend does
        // not happen inside `onConnectEnd` at all — the gesture posts, and
        // `CanvasContinuation` spends on a later render, after React has
        // committed the release.
        endConnectionDrag();
      });
    },
    [screenToFlowPosition, acceptsEmptyDrop, endConnectionDrag],
  );

  const handleMouseMove = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (!connecting.current) return;
      const over = latest.current.drawing.dropTargetOf(
        event.target instanceof Element ? event.target : null,
        screenToFlowPosition({ x: event.clientX, y: event.clientY }),
      );
      setPointerOver(over);
      const modifier = edgePointerModifier(over, event.altKey);
      if (modifier !== null) setModifierHeld(modifier);
    },
    [screenToFlowPosition],
  );

  /**
   * Where a caret target is drawn, read when the delete confirmation closes:
   * an Edge through the list React Flow drew, which carries its id, a Resource
   * by its node, and the canvas in place of either when it is not drawn.
   */
  const elementOf = useCallback(
    (target: EdgeCaretTarget): HTMLElement | SVGElement | null => {
      const elements = occurrenceElements(canvasElement(), latest.current.resourceNodeId);
      const localIds = new Set(latest.current.edges.map((edge) => edge.id));
      const localEdges = getEdges().filter((candidate) => localIds.has(candidate.id));
      return elements.caret(target, localEdges);
    },
    [getEdges],
  );

  const deleteSelectedEdge = useCallback(
    () => latest.current.authoring.askToDeleteSelected(elementOf),
    [elementOf],
  );

  const enterToolbar = useCallback(
    (edgeId: string) =>
      (event: ReactKeyboardEvent<SVGGElement>): void => {
        if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
        const first = toolbarOf(event.currentTarget, edgeId)?.querySelector('button');
        if (first === null || first === undefined) return;
        event.preventDefault();
        first.focus();
      },
    [],
  );

  /**
   * Repair the focus React Flow's native Edge Escape leaves on `body`.
   *
   * Its handler clears the selection and calls `blur()`, which is right for an
   * element it is deselecting and wrong for a canvas whose commands need a
   * defined graph focus. Deferred past React Flow's own handling, and applied
   * only when nothing else has taken focus in the meantime.
   */
  const repairFocus = useCallback(() => {
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      canvasElement()?.focus();
    });
  }, []);

  // Names rather than Titles: these are read into an Edge's accessible name
  // below, and a name is one line (ADR 0083).
  const resourceTitles = useMemo(() => edgeResourceTitles(placedResources), [placedResources]);
  const graphTitles = useMemo(() => edgeGraphTitles(graphs), [graphs]);

  /**
   * Decorate the projected Edges with the authoring facts React Flow reads.
   *
   * Only the Active Graph's Edges are selectable and focusable; an Edge
   * belonging to another Graph the Map draws is there to be seen, and putting it
   * in the tab order would place inert stops between a keyboard author and the
   * Edges they can act on. An Edge's toolbar is entered with Enter, not Tab.
   */
  const decorated = useMemo(() => {
    const context = { enabled, activeGraphId, selection, resourceTitles, graphTitles };
    return edges.map((edge): Edge => {
      const { edge: drawn, subject, focusSubject } = decorateEdgeFacts(edge, context);
      if (subject === null) return drawn;
      return {
        ...drawn,
        domAttributes: {
          // React Flow does not select an Edge when it receives focus, so Tab
          // to an Edge followed by Delete would act on whatever was selected
          // before. This is the bridge that makes the two agree.
          onFocus: () => selectFocusedEdge(focusSubject, onSelectEdge),
          onBlur: repairFocus,
          // Captured so React Flow's handler keeps its other keys (Escape
          // deselects); its Enter would only re-select the Edge.
          onKeyDownCapture: drawn.focusable ? enterToolbar(edge.id) : undefined,
        },
      };
    });
  }, [
    edges,
    activeGraphId,
    selection,
    enabled,
    resourceTitles,
    graphTitles,
    onSelectEdge,
    repairFocus,
    enterToolbar,
  ]);

  /**
   * Which Edge the pointer is over, released {@link HOVER_RELEASE_MS} after it
   * leaves. One release timer lets a pointer enter cancel a pending leave
   * for the same Edge when moving between its line, Title and toolbar.
   */
  const [hovered, setHovered] = useState<string | null>(null);
  const hoverRelease = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdHover = useCallback(() => {
    if (hoverRelease.current !== null) clearTimeout(hoverRelease.current);
    hoverRelease.current = null;
  }, []);
  useEffect(() => holdHover, [holdHover]);
  const hover = useCallback(
    (edgeId: string) => {
      holdHover();
      setHovered(edgeId);
    },
    [holdHover],
  );
  const clearHover = useCallback(
    (edgeId: string) => {
      holdHover();
      setHovered((current) => (current === edgeId ? null : current));
    },
    [holdHover],
  );
  const unhover = useCallback(
    (edgeId: string) => {
      holdHover();
      hoverRelease.current = setTimeout(() => clearHover(edgeId), HOVER_RELEASE_MS);
    },
    [clearHover, holdHover],
  );
  const handleEdgeMouseEnter = useCallback<EdgeMouseHandler>((_, edge) => hover(edge.id), [hover]);
  const handleEdgeMouseLeave = useCallback<EdgeMouseHandler>(
    (_, edge) => unhover(edge.id),
    [unhover],
  );

  const resourceName = useCallback(
    (resourceId: ResourceId): string => resourceTitles.get(resourceId) ?? resourceId,
    [resourceTitles],
  );

  /**
   * The sentence comes from the same retained refusal the Edge's alert region
   * draws, so the field and the region cannot disagree.
   */
  const completeTitle = useCallback(
    (title: string): string | null => {
      const refusal = authoring.completeTitle(title);
      return refusal === null ? null : describeAuthoringRefusal(refusal);
    },
    [authoring],
  );

  // **Every Edge surface is gated on `enabled`, not on the draft alone.** The
  // module cancels a draft the moment authoring is withdrawn, but that lands on
  // a notification and this renders before it. The gated draft stays `null`
  // while authoring is withdrawn, so a draft change then does not rebuild the
  // commands below.
  const draft = activeEdgeDraft(enabled, state.draft);

  // `editingTitle` is derived *inside* the memo: outside it, a fresh object each
  // render would defeat the memo and re-render every Edge. `hovered` is gated on
  // `enabled` for the reason the draft is.
  const commands: EdgeAuthoringCommands = useMemo<EdgeAuthoringCommands>(
    () => ({
      forEdge: (edgeId): EdgeAuthoringCommands => commandsByEdge?.get(edgeId) ?? commands,
      activeGraphId,
      ...edgeControlState(enabled, draft, hovered),
      refusal: state.refusal,
      hover,
      unhover,
      clearHover,
      resourceName,
      beginTitleEdit: authoring.beginTitleEdit,
      completeTitle,
      cancelTitleEdit: authoring.cancelDraft,
      setTitleHidden: (subject, hidden) => {
        authoring.setTitleHidden(subject, hidden);
      },
      deleteEdge: (subject) => {
        authoring.askToDelete([subject], elementOf);
      },
    }),
    [
      commandsByEdge,
      activeGraphId,
      draft,
      state.refusal,
      enabled,
      hovered,
      hover,
      unhover,
      clearHover,
      resourceName,
      authoring,
      completeTitle,
      elementOf,
    ],
  );

  const layer = useMemo(
    () => (
      <>
        <NewResourcePreview
          title={newResourceTitle}
          scale={drawing.previewScale}
          modifierHeld={modifierHeld}
          pointerOver={pointerOver}
          accepts={acceptsEmptyDrop}
        />
        {/*
        The canvas announcement channel: the one refusal with no surface left.

        Every other channel is owned by a surface that is still on screen — the
        Edge's toolbar, which reports its commands' refusals itself. A
        **completed pointer gesture** has none: the drag is over,
        its draft is gone, and this sentence is the whole of what the author is
        told. Which channel a refusal is on is Edge Authoring's answer, so this
        no longer has to infer it from an absent draft.
      */}
        {state.refusal?.kind === 'gesture' && (
          <span role="alert" className="canvas-refusal" data-testid="edge-gesture-refusal">
            {describeAuthoringRefusal(state.refusal.refusal)}
          </span>
        )}
      </>
    ),
    [
      newResourceTitle,
      drawing.previewScale,
      modifierHeld,
      pointerOver,
      acceptsEmptyDrop,
      state.refusal,
    ],
  );

  const reactFlowProps = useMemo<EdgeOwnedReactFlowProps>(
    () => ({
      onConnect: handleConnect,
      onConnectStart: handleConnectStart,
      onConnectEnd: handleConnectEnd,
      isValidConnection,
      onMouseMove: handleMouseMove,
      onEdgeMouseEnter: handleEdgeMouseEnter,
      onEdgeMouseLeave: handleEdgeMouseLeave,
      edgesReconnectable: false,
      edgesFocusable: false,
      deleteKeyCode: null,
      multiSelectionKeyCode: MULTI_SELECTION_KEYS,
      selectionKeyCode: 'Shift',
      selectionOnDrag: false,
    }),
    [
      handleConnect,
      handleConnectStart,
      handleConnectEnd,
      isValidConnection,
      handleMouseMove,
      handleEdgeMouseEnter,
      handleEdgeMouseLeave,
    ],
  );

  const connectionEndEligibility = useMemo(
    () => ({ mayOffer: mayOfferConnectionEnd }),
    [mayOfferConnectionEnd],
  );

  const provide = useCallback(
    (children: ReactNode) => (
      <ConnectionEndEligibilityContext.Provider value={connectionEndEligibility}>
        <ConnectionTargetProximityProvider>
          <EdgeAuthoringContext.Provider value={commands}>{children}</EdgeAuthoringContext.Provider>
        </ConnectionTargetProximityProvider>
      </ConnectionEndEligibilityContext.Provider>
    ),
    [commands, connectionEndEligibility],
  );

  return useMemo(
    () => ({
      commands,
      edges: decorated,
      edgeTypes: EDGE_TYPES,
      reactFlowProps,
      layer,
      provide,
      deleteSelectedEdge,
    }),
    [commands, decorated, reactFlowProps, layer, provide, deleteSelectedEdge],
  );
}
