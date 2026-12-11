import type { Viewport } from '@xyflow/react';
import type { EditorDrawerSide } from '@project/ui';

type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** Closest translation that fits the drawing, or shows as much of it as fits. */
function shift(start: number, end: number, near: number, far: number): number {
  const a = near - start;
  const b = far - end;
  return Math.max(Math.min(a, b), Math.min(0, Math.max(a, b)));
}

/**
 * How far across the screen the camera pans so a Resource and its toolbar sit
 * clear of the Editor Drawer docked to `side`: the least distance, and none
 * for a Resource already clear (RD-87). Nothing when the Editor Drawer leaves
 * no canvas beside it.
 */
export function panClearOfEditorDrawer(
  canvas: Bounds,
  editorDrawer: Bounds,
  side: EditorDrawerSide,
  resource: Bounds,
  toolbar: Bounds,
): number {
  const left = side === 'left' ? editorDrawer.right : canvas.left;
  const right = side === 'right' ? editorDrawer.left : canvas.right;
  if (right <= left || editorDrawer.right <= editorDrawer.left) return 0;
  return shift(
    Math.min(resource.left, toolbar.left),
    Math.max(resource.right, toolbar.right),
    left,
    right,
  );
}

/** The first match of `selector` drawn by `canvas` itself, not by a Map drawn inside it. */
function ownElement(canvas: HTMLElement, selector: string): Element | undefined {
  for (const element of canvas.querySelectorAll(selector)) {
    if (element.closest('.react-flow') === canvas) return element;
  }
  return undefined;
}

export type EditorDrawerRevealInputs = {
  /** This canvas's React Flow element. */
  readonly canvas: { readonly current: HTMLElement | null };
  /** The Editor Drawer's popup while an edit is open, else null. */
  readonly popup: HTMLElement | null;
  /** The selected edit's id: a new one begins a new reveal. */
  readonly editId: string | undefined;
  /** That the camera is part-way through a move (`useCameraMoving`). */
  readonly moving: boolean;
  readonly getViewport: () => Viewport;
  readonly setViewport: (viewport: Viewport) => Promise<boolean>;
};

type Reveal = { editId: string; resource: string };

export function scheduleEditorDrawerReveal(
  { canvas, popup, editId, moving, getViewport, setViewport }: EditorDrawerRevealInputs,
  resource: string | undefined,
  revealed: { current: Reveal | undefined },
): (() => void) | undefined {
  const element = canvas.current;
  const docked = popup?.parentElement;
  if (!element || !docked || editId === undefined || resource === undefined || moving) return;
  if (revealed.current?.editId === editId && revealed.current.resource === resource) return;
  const frame = requestAnimationFrame(() => {
    const key = CSS.escape(resource);
    const drawn = ownElement(element, `.react-flow__node[data-id="${key}"]`);
    const toolbar = ownElement(element, `[data-resource-rail-for="${key}"]`);
    if (!drawn || !toolbar) return;
    revealed.current = { editId, resource };
    const side: EditorDrawerSide = popup.dataset['side'] === 'left' ? 'left' : 'right';
    const x = panClearOfEditorDrawer(
      element.getBoundingClientRect(),
      docked.getBoundingClientRect(),
      side,
      drawn.getBoundingClientRect(),
      toolbar.getBoundingClientRect(),
    );
    if (x === 0) return;
    const view = getViewport();
    void setViewport({ ...view, x: view.x + x });
  });
  return () => cancelAnimationFrame(frame);
}

export function openEditorDrawer(popup: HTMLElement | null, editId: string | undefined) {
  return popup === null || editId === undefined ? undefined : { popup, editId };
}
