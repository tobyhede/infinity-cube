import {
  COLLAPSED_RESOURCE_SIZE,
  resourceSize,
  type ResourceId,
  type ResourceSize,
} from '@project/core';
import type { Placement } from '@project/graph';

/**
 * Keeping an editor in view (ADR 0178, ADR 0182): the visible canvas an editor
 * is drawn within, and when and how far the canvas camera pans to show it. The
 * canvas reads React Flow, calls these, and applies what they return. A pan is
 * not an Edit. A Map embedded in a Space Resource keeps its authored framing:
 * a source edit inside it is drawn in the Editor Drawer (ADR 0192).
 */

/** The screen pixels kept clear on each side of the visible canvas. */
const VIEW_MARGIN = 48;

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where the camera is: the screen position of the Map's origin, and the zoom. */
export interface CameraViewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** A drawn editor: its Resource and its rect, in Map coordinates. */
export interface EditorToShow {
  readonly resourceId: ResourceId;
  readonly rect: Rect;
}

/** What the camera last showed an editor for: the editor and the visible canvas it was drawn within. */
export interface EditorShown {
  readonly resourceId: ResourceId;
  readonly visibleCanvas: ResourceSize;
}

/** What `panToShowEditor` decides: what the camera now shows, and the pan in screen pixels, if any. */
export interface EditorPan {
  readonly shown: EditorShown | undefined;
  readonly pan?: { readonly x: number; readonly y: number };
}

/** Only take margin from space left over once the Closed Size would fit. */
function margin(available: number, closed: number, zoom: number): number {
  return Math.min(VIEW_MARGIN, Math.max(0, (available - closed * zoom) / 2));
}

/**
 * The visible canvas, in Map units at `zoom`: `area` (screen pixels) less a
 * margin, or the smaller of `area` and an embedded Map's `window` on each axis.
 * An area or window not yet measured has none, and caps nothing.
 */
export function visibleCanvas(
  area: ResourceSize,
  zoom: number,
  window?: ResourceSize,
): ResourceSize | undefined {
  const width = window === undefined ? area.width : Math.min(area.width, window.width);
  const height = window === undefined ? area.height : Math.min(area.height, window.height);
  if (!(area.width > 0 && area.height > 0 && width > 0 && height > 0)) return undefined;
  return {
    width: (width - 2 * margin(width, COLLAPSED_RESOURCE_SIZE.width, zoom)) / zoom,
    height: (height - 2 * margin(height, COLLAPSED_RESOURCE_SIZE.height, zoom)) / zoom,
  };
}

/** The first editor `drawn` places, at the rect it is drawn at, or none. */
export function editorToShow(
  drawn: Placement,
  editors: ReadonlyMap<ResourceId, unknown>,
): EditorToShow | undefined {
  for (const resourceId of editors.keys()) {
    const at = drawn.get(resourceId);
    if (at !== undefined) return { resourceId, rect: { x: at.x, y: at.y, ...resourceSize(at) } };
  }
  return undefined;
}

/** One axis of `leastPanToShow`: the start in view first, then as much of the end as fits. */
const shift = (start: number, end: number, low: number, high: number): number => {
  if (start < low) return low - start;
  if (end > high) return Math.max(high - end, low - start);
  return 0;
};

/**
 * How far the camera pans, in screen pixels, to show `rect` inside `area` less
 * the margin, by the least distance (ADR 0178): nothing for a rect already in
 * view, and the top-left kept in view for one larger than the area.
 */
function leastPanToShow(rect: Rect, viewport: CameraViewport, area: ResourceSize) {
  const left = rect.x * viewport.zoom + viewport.x;
  const top = rect.y * viewport.zoom + viewport.y;
  const horizontal = margin(area.width, COLLAPSED_RESOURCE_SIZE.width, viewport.zoom);
  const vertical = margin(area.height, COLLAPSED_RESOURCE_SIZE.height, viewport.zoom);
  return {
    x: shift(left, left + rect.width * viewport.zoom, horizontal, area.width - horizontal),
    y: shift(top, top + rect.height * viewport.zoom, vertical, area.height - vertical),
  };
}

const sameSize = (a: ResourceSize, b: ResourceSize): boolean =>
  a.width === b.width && a.height === b.height;

/**
 * Whether the camera pans to an editor, and by how much (ADR 0182): only when
 * an edit begins or the visible canvas changes, so a resize or a drag of the
 * editor, which changes its rect alone, never pans. `shown` is what the camera
 * showed last; the answer carries what it shows now. `editor` and
 * `drawnVisibleCanvas` are what the canvas drew, so both describe one drawing.
 */
export function panToShowEditor(
  shown: EditorShown | undefined,
  editor: EditorToShow | undefined,
  drawnVisibleCanvas: ResourceSize | undefined,
  viewport: CameraViewport,
  area: ResourceSize,
): EditorPan {
  if (editor === undefined || drawnVisibleCanvas === undefined) return { shown: undefined };
  if (shown?.resourceId === editor.resourceId && sameSize(shown.visibleCanvas, drawnVisibleCanvas))
    return { shown };
  const pan = leastPanToShow(editor.rect, viewport, area);
  const next = { resourceId: editor.resourceId, visibleCanvas: drawnVisibleCanvas };
  return pan.x === 0 && pan.y === 0 ? { shown: next } : { shown: next, pan };
}
