import type { EditorDrawerSide } from '@project/ui';

/**
 * Whether and how far the camera pans a Resource clear of the Editor Drawer
 * when a source edit begins (RD-87), with no React (ADR 0184).
 * `use-reveal-clear-of-editor-drawer.ts` measures the drawing and applies what
 * these answer.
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
  readonly editorDrawer: Bounds;
  readonly resource: Bounds;
  readonly toolbar: Bounds;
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
): { readonly revealed: EditorDrawerReveal | undefined; readonly pan?: number } {
  if (revealed?.editId === request.editId && revealed.resource === request.resource)
    return { revealed };
  if (measured === undefined) return { revealed };
  const next = { editId: request.editId, resource: request.resource };
  const pan = panClearOfEditorDrawer(
    measured.canvas,
    measured.editorDrawer,
    request.side,
    measured.resource,
    measured.toolbar,
  );
  return pan === 0 ? { revealed: next } : { revealed: next, pan };
}
