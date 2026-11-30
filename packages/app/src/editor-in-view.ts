import {
  COLLAPSED_RESOURCE_SIZE,
  resourceSize,
  type MapPosition,
  type ResourceId,
  type ResourceSize,
} from '@project/core';
import type { Placement } from '@project/graph';
import type { EmbeddedBounds } from './embedded-map';

/**
 * Keeping an editor in view (ADR 0178, ADR 0182): the visible canvas an editor
 * is drawn within, and when and how far the canvas camera pans, or an embedded
 * Map's framing shifts, to show it. Every decision is here, for the canvas and
 * for a Map embedded in it; the canvas
 * reads React Flow, calls these, and applies what they return. A pan is not an
 * Edit.
 */

/** The screen pixels kept clear on each side of the visible canvas. */
const VIEW_MARGIN = 48;

const ORIGIN: MapPosition = { x: 0, y: 0 };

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

/** Where a framing draws an embedded Map: its offset and zoom inside its window. */
export interface DrawnFraming {
  readonly offset: MapPosition;
  readonly zoom: number;
}

/** A Map drawn inside a Space Resource: the window it is clipped to, where that sits, and where its authored framing draws it. */
export interface EmbeddedWindow {
  /** The window, in the canvas's Map units. */
  readonly bounds: EmbeddedBounds;
  /** Where the embedded Map's origin is drawn on the canvas. */
  readonly absolute: MapPosition;
  /** Where its authored framing draws it, before any shift to show an editor. */
  readonly authored: DrawnFraming;
}

/** What an embedded Map last showed an editor for, and how far its framing is shifted, in Map units. */
export interface EmbeddedEditorView {
  readonly shown: EditorShown | undefined;
  readonly offset: MapPosition;
}

/** An embedded Map showing no editor: its authored framing, not shifted. */
export const EMBEDDED_AT_AUTHORED: EmbeddedEditorView = { shown: undefined, offset: ORIGIN };

/** An embedded Map's window, in screen pixels at the canvas `zoom`. */
export function embeddedWindowSize(bounds: EmbeddedBounds, zoom: number): ResourceSize {
  return {
    width: (bounds.right - bounds.left) * zoom,
    height: (bounds.bottom - bounds.top) * zoom,
  };
}

/** What `embeddedEditorInView` decides for one drawing of an embedded Map. */
export interface EmbeddedEditorInView {
  /** The next view; the same object as the previous one when nothing changed. */
  readonly view: EmbeddedEditorView;
  /** Where the embedded Map is drawn: its authored framing, shifted to show the editor. */
  readonly framing: DrawnFraming;
  /** The editor's rect on the canvas, for the canvas camera to keep in view, or none. */
  readonly editorOnCanvas: EditorToShow | undefined;
}

/**
 * Keeping an editor in view inside an embedded Map. Its framing shifts within
 * its window when an edit begins or the visible canvas changes
 * (`panToShowEditor`), and goes back to its authored framing when the edit ends;
 * the canvas camera then keeps the editor's rect on the canvas in view, as it does any editor.
 * `editor` is in the embedded Map's coordinates, at the rect it is drawn at.
 */
export function embeddedEditorInView(
  previous: EmbeddedEditorView,
  editor: EditorToShow | undefined,
  drawnVisibleCanvas: ResourceSize | undefined,
  window: EmbeddedWindow,
  zoom: number,
): EmbeddedEditorInView {
  const { bounds, absolute, authored } = window;
  const inWindow = editor && {
    resourceId: editor.resourceId,
    rect: {
      ...editor.rect,
      x: editor.rect.x * authored.zoom + authored.offset.x,
      y: editor.rect.y * authored.zoom + authored.offset.y,
    },
  };
  const decided = panToShowEditor(
    previous.shown,
    inWindow,
    drawnVisibleCanvas,
    { x: -bounds.left * zoom, y: -bounds.top * zoom, zoom },
    embeddedWindowSize(bounds, zoom),
  );
  const view =
    decided.shown === previous.shown
      ? previous
      : {
          shown: decided.shown,
          offset: decided.pan ? { x: decided.pan.x / zoom, y: decided.pan.y / zoom } : ORIGIN,
        };
  const { offset } = view;
  return {
    view,
    framing: {
      zoom: authored.zoom,
      offset: { x: authored.offset.x + offset.x, y: authored.offset.y + offset.y },
    },
    editorOnCanvas: inWindow && {
      resourceId: inWindow.resourceId,
      rect: {
        ...inWindow.rect,
        x: absolute.x + offset.x + inWindow.rect.x,
        y: absolute.y + offset.y + inWindow.rect.y,
      },
    },
  };
}
