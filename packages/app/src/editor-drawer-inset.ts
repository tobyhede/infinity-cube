import type { EditorDrawerInset } from '@project/ui';

/**
 * The band of the canvas the Command Dock occupies, which the Editor Drawer
 * stays out of so the Dock covers neither its tabs nor Save (ADR 0192): the
 * Dock's depth from the edge it is docked to, and the gap the canvas shows
 * between the two.
 */

/** The canvas left showing between the Command Dock and the drawer. */
const DOCK_GAP = 8;

/** The part of a `DOMRect` the band is measured from. */
export interface Edges {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The inset that keeps the drawer clear of a Dock drawn at `dock` on `edge` of `container`. */
export const dockInset = (
  edge: string | undefined,
  container: Edges,
  dock: Edges,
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
    default:
      return {};
  }
};

const sameInset = (a: EditorDrawerInset, b: EditorDrawerInset): boolean =>
  a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

/** The inset of the Command Dock drawn as a child of `container`; none where no Dock is drawn. */
const measuredInset = (container: HTMLElement, dock: HTMLElement | null): EditorDrawerInset =>
  dock === null
    ? {}
    : dockInset(
        dock.dataset['edge'],
        container.getBoundingClientRect(),
        dock.getBoundingClientRect(),
      );

/**
 * Tell `onChange` the inset of the Command Dock in `container` now, and again
 * as the container or the Dock resizes, as the Dock is drawn or goes, and once
 * the Dock's slide to a slot ends, each time it differs. Answers how to stop,
 * or nothing where there is no container.
 */
export const watchDockInset = (
  container: HTMLElement | null,
  onChange: (inset: EditorDrawerInset) => void,
): (() => void) | undefined => {
  if (container === null) return undefined;
  let last: EditorDrawerInset | null = null;
  const dock = (): HTMLElement | null =>
    container.querySelector<HTMLElement>(':scope > .command-dock');
  const measure = (): void => {
    const next = measuredInset(container, dock());
    if (last !== null && sameInset(last, next)) return;
    last = next;
    onChange(next);
  };
  const resized = new ResizeObserver(measure);
  resized.observe(container);
  // The Dock grows and shrinks with its disclosures and the presenting
  // switch, so it is watched as well as the container, whichever Dock is drawn.
  let watchedDock: HTMLElement | null = null;
  const follow = (): void => {
    const drawn = dock();
    if (drawn !== watchedDock) {
      if (watchedDock !== null) resized.unobserve(watchedDock);
      if (drawn !== null) resized.observe(drawn);
      watchedDock = drawn;
    }
    measure();
  };
  follow();
  const mounted = new MutationObserver(follow);
  mounted.observe(container, { childList: true });
  // The Dock slides to a new slot, so its place is read again once it stops.
  const slid = (event: TransitionEvent): void => {
    if (event.target === dock()) measure();
  };
  container.addEventListener('transitionend', slid);
  return () => {
    resized.disconnect();
    mounted.disconnect();
    container.removeEventListener('transitionend', slid);
  };
};
