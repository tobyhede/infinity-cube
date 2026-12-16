import type { Viewport } from '@xyflow/react';
import type { EditorDrawerFrame, EditorDrawerSide } from '@project/ui';

/**
 * Whether and how far the camera pans a Resource clear of the Editor Drawer
 * when a source edit begins (RD-87), with no React (ADR 0184): the pure
 * decision, and the frame-scheduled measuring that feeds it and applies its
 * answer. `use-reveal-clear-of-editor-drawer.ts` only runs it.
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
 * 24px clear of the Editor Drawer docked to `side` (RD-87). A narrower
 * canvas gives the Resource and toolbar as much of that margin as fits.
 */
export function panClearOfEditorDrawer(
  canvas: Bounds,
  editorDrawer: Bounds,
  side: EditorDrawerSide,
  resource: Bounds,
  toolbar: Bounds,
): number {
  if (editorDrawer.top >= canvas.bottom) {
    return shift(
      Math.min(resource.left, toolbar.left),
      Math.max(resource.right, toolbar.right),
      canvas.left,
      canvas.right,
    );
  }
  const left = side === 'left' ? editorDrawer.right : canvas.left;
  const right = side === 'right' ? editorDrawer.left : canvas.right;
  if (right <= left || editorDrawer.right <= editorDrawer.left) return 0;
  const start = Math.min(resource.left, toolbar.left);
  const end = Math.max(resource.right, toolbar.right);
  const margin = Math.min(24, Math.max(0, right - left - (end - start)));
  return side === 'left'
    ? shift(start, end, left + margin, right)
    : shift(start, end, left, right - margin);
}

/** The edit, and the Resource drawn for it, that the camera last panned clear of the Editor Drawer. */
export interface EditorDrawerReveal {
  readonly editId: string;
  readonly resource: string;
}

/** The edit to reveal, the Resource drawn on the canvas for it, and the side the Editor Drawer is docked to. */
export interface EditorDrawerRevealRequest extends EditorDrawerReveal {
  readonly side: EditorDrawerSide;
}

/** Where the canvas drew each part, on screen. */
export interface EditorDrawerRevealMeasured {
  readonly canvas: Bounds;
  readonly bottomDock?: Bounds | undefined;
  readonly editorDrawer: Bounds;
  readonly resource: Bounds;
  readonly toolbar: Bounds;
}

/** What was revealed after a decision, and how far across the screen to pan, if at all. */
export interface EditorDrawerRevealAnswer {
  readonly revealed: EditorDrawerReveal | undefined;
  readonly pan?: number;
  readonly panY?: number;
}

function alreadyRevealed(
  previous: EditorDrawerReveal | undefined,
  request: EditorDrawerReveal,
): boolean {
  return previous?.editId === request.editId && previous.resource === request.resource;
}

function verticalPan(measured: EditorDrawerRevealMeasured, pan: number): number {
  const { resource, toolbar, canvas, bottomDock } = measured;
  const top = Math.min(resource.top, toolbar.top);
  const bottom = Math.max(resource.bottom, toolbar.bottom);
  const stacked = measured.editorDrawer.top >= canvas.bottom;
  const margin = stacked
    ? Math.min(24, Math.max(0, canvas.bottom - canvas.top - (bottom - top)))
    : 0;
  let limit = canvas.bottom - margin;
  if (bottomDock) {
    for (const box of [resource, toolbar]) {
      if (box.left + pan < bottomDock.right && box.right + pan > bottomDock.left) {
        limit = Math.min(limit, bottomDock.top + (bottom - box.bottom));
      }
    }
  }
  return shift(top, bottom, canvas.top, limit);
}

/**
 * Whether the camera pans to reveal a Resource beside the Editor Drawer, and
 * by how much: once for each edit and the Resource drawn for it, so the camera
 * coming to rest after that pan never pans again. `revealed` is what was
 * revealed last; the answer carries what is revealed now. With nothing
 * `measured`, the Resource is not drawn yet, and nothing is revealed.
 */
export function revealClearOfEditorDrawer(
  revealed: EditorDrawerReveal | undefined,
  request: EditorDrawerRevealRequest,
  measured: EditorDrawerRevealMeasured | undefined,
): EditorDrawerRevealAnswer {
  if (alreadyRevealed(revealed, request)) return { revealed };
  if (measured === undefined) return { revealed };
  const next = { editId: request.editId, resource: request.resource };
  const pan = panClearOfEditorDrawer(
    measured.canvas,
    measured.editorDrawer,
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

/** Where `canvas` drew the Resource, its toolbar and the Editor Drawer, or nothing while the Resource is not drawn. */
function measure(
  canvas: HTMLElement,
  editorDrawer: HTMLElement,
  drawingSelector: string,
  toolbarSelector: string,
): EditorDrawerRevealMeasured | undefined {
  const drawn = ownElement(canvas, drawingSelector);
  const toolbar = ownElement(canvas, toolbarSelector);
  if (!drawn || !toolbar) return undefined;
  return {
    canvas: canvas.getBoundingClientRect(),
    bottomDock: canvas
      .closest('.graph-area')
      ?.querySelector('.command-dock[data-edge="bottom"]')
      ?.getBoundingClientRect(),
    editorDrawer: editorDrawer.getBoundingClientRect(),
    resource: drawn.getBoundingClientRect(),
    toolbar: toolbar.getBoundingClientRect(),
  };
}

/** What a canvas gives to pan its edited Resource clear of the Editor Drawer. */
export interface EditorDrawerRevealInputs {
  /** This canvas's React Flow element. */
  readonly canvas: { readonly current: HTMLElement | null };
  /** Where the Editor Drawer is docked while an edit is open, else null. */
  readonly editorDrawer: EditorDrawerFrame | null;
  /** The selected edit's id: a new one begins a new reveal. */
  readonly editId: string | undefined;
  /** That the camera is part-way through a move (`useCameraMoving`). */
  readonly moving: boolean;
  readonly getViewport: () => Viewport;
  readonly setViewport: (viewport: Viewport) => Promise<boolean>;
}

/**
 * Measure a frame from now, when the canvas and the Editor Drawer have been
 * drawn, and pan as `revealClearOfEditorDrawer` decides, keeping what it
 * revealed in `revealed`. Nothing while the camera moves, since setting the
 * viewport stops a move part-way. Answers how to cancel the frame.
 */
export function scheduleEditorDrawerReveal(
  { canvas, editorDrawer, editId, moving, getViewport, setViewport }: EditorDrawerRevealInputs,
  resource: string | undefined,
  revealed: { current: EditorDrawerReveal | undefined },
): (() => void) | undefined {
  const element = canvas.current;
  if (!element || !editorDrawer || editId === undefined || resource === undefined || moving)
    return undefined;
  const { element: docked, side } = editorDrawer;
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
    const next = revealClearOfEditorDrawer(revealed.current, request, measured);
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

/** The Editor Drawer the canvas pans clear of while an edit is open. */
export const openEditorDrawer = (
  frame: EditorDrawerFrame | null,
  editId: string | undefined,
): { readonly frame: EditorDrawerFrame; readonly editId: string } | undefined =>
  frame === null || editId === undefined ? undefined : { frame, editId };
