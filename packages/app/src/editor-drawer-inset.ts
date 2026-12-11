import type { EditorDrawerInset } from '@project/ui';
import type { DockEdge } from './dock-placement';

/**
 * The band of the canvas the Command Dock occupies, which the Editor Drawer
 * stays out of so the Dock covers neither its tabs nor Save (ADR 0192): the
 * Dock's depth from the edge it is docked to, and the gap the canvas shows
 * between the two.
 */

/** The canvas left showing between the Command Dock and the drawer. */
const DOCK_GAP = 8;

/** The part of a `DOMRect` the band is measured from. */
type RectSides = Pick<DOMRectReadOnly, 'top' | 'right' | 'bottom' | 'left'>;

/** The inset that keeps the drawer clear of a Dock drawn at `dock` on `edge` of `container`. */
export const dockInset = (
  edge: DockEdge | undefined,
  container: RectSides,
  dock: RectSides,
): EditorDrawerInset => {
  const band = (depth: number): number => Math.max(0, Math.round(depth) + DOCK_GAP);
  switch (edge) {
    case 'top':
      return { top: band(dock.bottom - container.top) };
    case 'bottom':
      return { bottom: band(container.bottom - dock.top) };
    case 'left':
      return { left: band(dock.right - container.left) };
    case 'right':
      return { right: band(container.right - dock.left) };
    case undefined:
      return {};
  }
};

const sameInset = (a: EditorDrawerInset, b: EditorDrawerInset): boolean =>
  a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

/** The Dock reports its own frame and slot as it mounts, moves and unmounts. */
export interface DockFrame {
  readonly element: HTMLElement;
  readonly edge: DockEdge;
}

export function reportDockFrame(
  element: HTMLElement | null,
  edge: DockEdge,
  report?: (frame: DockFrame | null) => void,
): (() => void) | undefined {
  if (element === null || report === undefined) return undefined;
  report({ element, edge });
  return () => report(null);
}

/** Measure the Dock now, on resize and after it finishes sliding to its slot. */
export function watchDockInset(
  container: HTMLElement | null,
  dock: DockFrame | null,
  onChange: (inset: EditorDrawerInset) => void,
): (() => void) | undefined {
  if (container === null || dock === null) {
    onChange({});
    return undefined;
  }
  let last: EditorDrawerInset | null = null;
  const measure = (): void => {
    const next = dockInset(
      dock.edge,
      container.getBoundingClientRect(),
      dock.element.getBoundingClientRect(),
    );
    if (last !== null && sameInset(last, next)) return;
    last = next;
    onChange(next);
  };
  const resized = new ResizeObserver(measure);
  resized.observe(container);
  resized.observe(dock.element);
  measure();
  const slid = (event: TransitionEvent): void => {
    if (event.target === dock.element) measure();
  };
  dock.element.addEventListener('transitionend', slid);
  return () => {
    resized.disconnect();
    dock.element.removeEventListener('transitionend', slid);
  };
}
