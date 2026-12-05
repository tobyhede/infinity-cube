import type { CSSProperties } from 'react';

/**
 * How a drawn Mermaid diagram fits the room below the Resource's Title (ADR
 * 0191), decided outside React (ADR 0184): scaled to the room on both axes,
 * keeping its proportions, where the room has a height of its own, and to its
 * width otherwise.
 */

/** The inset the diagram and its notes are drawn at inside the rect. */
export const INSET = 12;

/**
 * The box around the diagram or a note: filling the positioned room where a
 * diagram fills it, and otherwise in flow at the top of it.
 */
export const drawnBoxStyle = (fills: boolean): CSSProperties =>
  fills
    ? { position: 'absolute', inset: 0, padding: INSET, boxSizing: 'border-box' }
    : { position: 'relative', padding: INSET };

/** How a diagram is drawn: the box its SVG is inserted into, and the SVG's height in that box. */
export interface DiagramFit {
  readonly box: CSSProperties;
  readonly svgHeight: '100%' | 'auto';
}

/**
 * The one place `bounded` decides how a diagram is drawn: in a bounded room,
 * the box is the whole room and the SVG fills it on both axes; otherwise the
 * box is the room's width and the SVG is as tall as that width makes it.
 */
export const diagramFit = (bounded: boolean): DiagramFit =>
  bounded
    ? { box: { width: '100%', height: '100%' }, svgHeight: '100%' }
    : { box: { width: '100%' }, svgHeight: 'auto' };

/**
 * The view box of an SVG Mermaid drew: its own, or for one that declares its
 * size but no view box, one of that size, so it can be scaled; otherwise none.
 */
export const viewBoxOf = (
  viewBox: string | null,
  width: string | null,
  height: string | null,
): string | null => {
  if (viewBox !== null) return viewBox;
  const across = userUnits(width);
  const down = userUnits(height);
  return across > 0 && down > 0 ? `0 0 ${String(across)} ${String(down)}` : null;
};

/**
 * A declared SVG length in user units: a number alone or in px. Any other unit,
 * such as `%` or `em`, gives no size to make a view box from, so it answers 0.
 */
const userUnits = (length: string | null): number => {
  const match = /^\s*(\d+(?:\.\d+)?|\.\d+)(?:px)?\s*$/.exec(length ?? '');
  return match === null ? 0 : Number(match[1]);
};

/**
 * Make the SVG drawn inside `box` scale to it, keeping its proportions, as
 * `fit` says: in a bounded box on both axes, so it meets the box on its
 * limiting axis, and otherwise to the box's width. Mermaid
 * caps a diagram at the width it was laid out at, which is lifted. Mermaid's
 * other styling of the SVG is kept.
 */
export const fitDiagramIn = (box: Element | null, fit: DiagramFit): void => {
  const svg = box?.querySelector('svg');
  if (!(svg instanceof SVGSVGElement)) return;
  const viewBox = viewBoxOf(
    svg.getAttribute('viewBox'),
    svg.getAttribute('width'),
    svg.getAttribute('height'),
  );
  if (viewBox !== null) svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.style.display = 'block';
  svg.style.width = '100%';
  svg.style.height = fit.svgHeight;
  svg.style.maxWidth = 'none';
};

/**
 * Whether `room` has a height of its own for a diagram to fill, rather than
 * one its content gives it. A drawing in flow grows the room to its own
 * height, so the room is measured with `drawnIn` positioned over it for the
 * moment of the reading, adding no height, whichever way it is drawn: a room
 * of no height is then one its content sizes. `drawnIn`'s own position is
 * put back before the page is drawn.
 */
export const roomHasHeight = (room: HTMLElement, drawnIn: HTMLElement): boolean => {
  const { position, inset } = drawnIn.style;
  drawnIn.style.position = 'absolute';
  drawnIn.style.inset = '0';
  const height = room.clientHeight;
  drawnIn.style.position = position;
  drawnIn.style.inset = inset;
  return height > 0;
};

/**
 * Watch the room `drawnIn` is drawn in, telling `tell` whether it has a
 * height of its own each time it is resized, and once at once, except while
 * the room is not laid out. Answers how to stop watching. Where the page
 * cannot observe a size, it watches nothing, and the room is taken to have one.
 */
export const watchRoom = (
  drawnIn: HTMLElement | null,
  tell: (bounded: boolean) => void,
): (() => void) | undefined => {
  const room = drawnIn?.parentElement;
  if (drawnIn === null || room === null || room === undefined) return undefined;
  if (!('ResizeObserver' in window)) return undefined;
  const read = (): void => {
    // A room laid out not at all, as under `display: none` in an inactive
    // Open Space, has no height to report; its answer stands until shown.
    if (room.getClientRects().length === 0) return;
    tell(roomHasHeight(room, drawnIn));
  };
  read();
  const observer = new ResizeObserver(read);
  observer.observe(room);
  return () => observer.disconnect();
};
