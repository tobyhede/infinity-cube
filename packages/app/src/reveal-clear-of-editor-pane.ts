import type { Viewport } from '@xyflow/react';
import type { EditorPaneFrame, EditorPaneSide } from '@project/ui';
import { DOCK_EDGES, type DockEdge } from './dock-placement';

/**
 * Whether and how far the camera pans a Resource clear of the Editor Pane
 * when a source edit begins (RD-87), with no React (ADR 0184): the pure
 * decision, and the frame-scheduled measuring that feeds it and applies its
 * answer. `use-reveal-clear-of-editor-pane.ts` only runs it.
 */

type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** Closest translation that fits the drawing, or shows as much of it as fits. */
function shift(start: number, end: number, near: number, far: number): number {
  const a = near - start;
  const b = far - end;
  return Math.max(Math.min(a, b), Math.min(0, Math.max(a, b)));
}

/**
 * How far across the screen the camera pans so a Resource and its toolbar sit
 * 24px clear of the Editor Pane docked to `side` (RD-87). A narrower
 * canvas gives the Resource and toolbar as much of that margin as fits.
 */
export function panClearOfEditorPane(
  canvas: Bounds,
  editorPane: Bounds,
  side: EditorPaneSide,
  resource: Bounds,
  toolbar: Bounds,
): number {
  if (editorPane.top >= canvas.bottom) {
    return shift(
      Math.min(resource.left, toolbar.left),
      Math.max(resource.right, toolbar.right),
      canvas.left,
      canvas.right,
    );
  }
  const left = side === 'left' ? Math.max(editorPane.right, canvas.left) : canvas.left;
  const right = side === 'right' ? Math.min(editorPane.left, canvas.right) : canvas.right;
  if (right <= left || editorPane.right <= editorPane.left) return 0;
  const start = Math.min(resource.left, toolbar.left);
  const end = Math.max(resource.right, toolbar.right);
  const margin = Math.min(24, Math.max(0, right - left - (end - start)));
  return side === 'left'
    ? shift(start, end, left + margin, right)
    : shift(start, end, left, right - margin);
}

/** The edit, and the Resource drawn for it, that the camera last panned clear of the Editor Pane. */
export interface EditorPaneReveal {
  readonly editId: string;
  readonly resource: string;
}

/** The edit to reveal, the Resource drawn on the canvas for it, and the side the Editor Pane is docked to. */
export interface EditorPaneRevealRequest extends EditorPaneReveal {
  readonly side: EditorPaneSide;
}

/** Where the canvas drew each part, on screen. */
export interface EditorPaneRevealMeasured {
  readonly canvas: Bounds;
  /** The Command Dock over this canvas, and the edge it is docked to. */
  readonly dock?: { readonly edge: DockEdge; readonly bounds: Bounds } | undefined;
  readonly editorPane: Bounds;
  readonly resource: Bounds;
  readonly toolbar: Bounds;
}

/** What was revealed after a decision, and how far across the screen to pan, if at all. */
export interface EditorPaneRevealAnswer {
  readonly revealed: EditorPaneReveal | undefined;
  readonly pan?: number;
  readonly panY?: number;
}

function alreadyRevealed(
  previous: EditorPaneReveal | undefined,
  request: EditorPaneReveal,
): boolean {
  return previous?.editId === request.editId && previous.resource === request.resource;
}

const stackedUnder = ({ canvas, editorPane }: EditorPaneRevealMeasured): boolean =>
  editorPane.top >= canvas.bottom;

/** That the Editor Pane beside the canvas leaves it no width to reveal in. */
function takesWholeWidth(measured: EditorPaneRevealMeasured, side: EditorPaneSide): boolean {
  if (stackedUnder(measured)) return false;
  const { canvas, editorPane } = measured;
  const left = side === 'left' ? Math.max(editorPane.right, canvas.left) : canvas.left;
  const right = side === 'right' ? Math.min(editorPane.left, canvas.right) : canvas.right;
  return right <= left || editorPane.right <= editorPane.left;
}

/**
 * The canvas left clear of a Dock on its left or right edge beside the
 * Resource or toolbar once the camera has panned `panY` down the screen.
 */
function clearOfSideDock(measured: EditorPaneRevealMeasured, panY: number): Bounds {
  const { canvas, dock, resource, toolbar } = measured;
  if (dock === undefined || dock.edge === 'top' || dock.edge === 'bottom') return canvas;
  const { bounds } = dock;
  const beside = [resource, toolbar].some(
    (box) => box.top + panY < bounds.bottom && box.bottom + panY > bounds.top,
  );
  if (!beside) return canvas;
  return {
    top: canvas.top,
    bottom: canvas.bottom,
    left: dock.edge === 'left' ? Math.max(canvas.left, bounds.right) : canvas.left,
    right: dock.edge === 'right' ? Math.min(canvas.right, bounds.left) : canvas.right,
  };
}

function verticalPan(measured: EditorPaneRevealMeasured, pan: number): number {
  const { resource, toolbar, canvas, dock } = measured;
  const top = Math.min(resource.top, toolbar.top);
  const bottom = Math.max(resource.bottom, toolbar.bottom);
  const margin = stackedUnder(measured)
    ? Math.min(24, Math.max(0, canvas.bottom - canvas.top - (bottom - top)))
    : 0;
  let near = canvas.top;
  let far = canvas.bottom - margin;
  if (dock && (dock.edge === 'top' || dock.edge === 'bottom')) {
    const { bounds } = dock;
    for (const box of [resource, toolbar]) {
      if (box.left + pan < bounds.right && box.right + pan > bounds.left) {
        if (dock.edge === 'bottom') far = Math.min(far, bounds.top + (bottom - box.bottom));
        else near = Math.max(near, bounds.bottom - (box.top - top));
      }
    }
  }
  return shift(top, bottom, near, far);
}

/**
 * Whether the camera pans to reveal a Resource beside the Editor Pane, and
 * by how much: once for each edit and the Resource drawn for it, so the camera
 * coming to rest after that pan never pans again. `revealed` is what was
 * revealed last; the answer carries what is revealed now. With nothing
 * `measured`, the Resource is not drawn yet, and nothing is revealed.
 */
export function revealClearOfEditorPane(
  revealed: EditorPaneReveal | undefined,
  request: EditorPaneRevealRequest,
  measured: EditorPaneRevealMeasured | undefined,
): EditorPaneRevealAnswer {
  if (alreadyRevealed(revealed, request)) return { revealed };
  if (measured === undefined) return { revealed };
  const next = { editId: request.editId, resource: request.resource };
  if (takesWholeWidth(measured, request.side)) return { revealed: next };
  // A side Dock leaves the vertical pan alone, so the pan across can allow for
  // where the vertical pan leaves the Resource and toolbar beside that Dock.
  const pan = panClearOfEditorPane(
    clearOfSideDock(measured, verticalPan(measured, 0)),
    measured.editorPane,
    request.side,
    measured.resource,
    measured.toolbar,
  );
  const panY = verticalPan(measured, pan);
  if (pan === 0) return panY === 0 ? { revealed: next } : { revealed: next, panY };
  return panY === 0 ? { revealed: next, pan } : { revealed: next, pan, panY };
}

/** The first match of `selector` drawn by `canvas` itself, not by a Map drawn inside it. */
function ownElement(
  canvas: HTMLElement,
  selector: string,
  root: Element = canvas,
): Element | undefined {
  if (root.matches(selector) && root.closest('.react-flow') === canvas) return root;
  for (const element of root.querySelectorAll(selector)) {
    if (element.closest('.react-flow') === canvas) return element;
  }
  return undefined;
}

/** Where `canvas` drew the Resource, its toolbar and the Editor Pane, or nothing while the Resource is not drawn. */
function measure(
  canvas: HTMLElement,
  editorPane: HTMLElement,
  drawingSelector: string,
  toolbarSelector: string,
): EditorPaneRevealMeasured | undefined {
  const drawn = ownElement(canvas, drawingSelector);
  const toolbar = ownElement(canvas, toolbarSelector);
  if (!drawn || !toolbar) return undefined;
  const dock = canvas.closest('.graph-area')?.querySelector('.command-dock[data-edge]');
  const edge = DOCK_EDGES.find((candidate) => candidate === dock?.getAttribute('data-edge'));
  return {
    canvas: canvas.getBoundingClientRect(),
    dock: dock && edge !== undefined ? { edge, bounds: dock.getBoundingClientRect() } : undefined,
    editorPane: editorPane.getBoundingClientRect(),
    resource: drawn.getBoundingClientRect(),
    toolbar: toolbar.getBoundingClientRect(),
  };
}

/** What a canvas gives to pan its edited Resource clear of the Editor Pane. */
export interface EditorPaneRevealInputs {
  /** This canvas's React Flow element. */
  readonly canvas: { readonly current: HTMLElement | null };
  /** Where the Editor Pane is docked while an edit is open, else null. */
  readonly editorPane: EditorPaneFrame | null;
  /** The selected edit's id: a new one begins a new reveal. */
  readonly editId: string | undefined;
  /** That the camera is part-way through a move (`useCameraMoving`). */
  readonly moving: boolean;
  readonly getViewport: () => Viewport;
  readonly setViewport: (viewport: Viewport) => Promise<boolean>;
}

/**
 * Measure a frame from now, when the canvas and the Editor Pane have been
 * drawn, and pan as `revealClearOfEditorPane` decides, keeping what it
 * revealed in `revealed`. Nothing while the camera moves, since setting the
 * viewport stops a move part-way. Answers how to cancel the frame.
 */
export function scheduleEditorPaneReveal(
  { canvas, editorPane, editId, moving, getViewport, setViewport }: EditorPaneRevealInputs,
  resource: string | undefined,
  revealed: { current: EditorPaneReveal | undefined },
): (() => void) | undefined {
  const element = canvas.current;
  if (!element || !editorPane || editId === undefined || resource === undefined || moving)
    return undefined;
  const { element: docked, side } = editorPane;
  const request = { editId, resource, side };
  // Skip scheduling and measuring an edit that already has clearance.
  if (alreadyRevealed(revealed.current, request)) return undefined;
  const key = CSS.escape(resource);
  const drawingSelector = `.react-flow__node[data-id="${key}"]`;
  const toolbarSelector = `[data-resource-rail-for="${key}"]`;
  const targetSelector = `${drawingSelector}, ${toolbarSelector}`;
  let observer: MutationObserver | undefined;
  let frame: number;
  const attempt = (): void => {
    const measured = measure(element, docked, drawingSelector, toolbarSelector);
    if (measured === undefined) {
      // Wait for the edited placement or its toolbar to appear before measuring again.
      observer ??= new MutationObserver((records) => {
        const targetAdded = records.some(({ addedNodes }) =>
          Array.from(addedNodes).some(
            (node) =>
              node instanceof Element && ownElement(element, targetSelector, node) !== undefined,
          ),
        );
        if (!targetAdded) return;
        observer?.disconnect();
        frame = requestAnimationFrame(attempt);
      });
      observer.observe(element, { childList: true, subtree: true });
      return;
    }
    const next = revealClearOfEditorPane(revealed.current, request, measured);
    revealed.current = next.revealed;
    if (next.pan === undefined && next.panY === undefined) return;
    const view = getViewport();
    void setViewport({ ...view, x: view.x + (next.pan ?? 0), y: view.y + (next.panY ?? 0) });
  };
  frame = requestAnimationFrame(attempt);

  return () => {
    observer?.disconnect();
    cancelAnimationFrame(frame);
  };
}

/** The Editor Pane the canvas pans clear of while an edit is open. */
export const openEditorPane = (
  frame: EditorPaneFrame | null,
  editId: string | undefined,
): { readonly frame: EditorPaneFrame; readonly editId: string } | undefined =>
  frame === null || editId === undefined ? undefined : { frame, editId };
