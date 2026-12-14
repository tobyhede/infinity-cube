import type { ResourceId } from '@project/core';
import type { MapSurface } from './map-surface';

/**
 * Where the caret goes once Remove from Map has taken Resources off a drawing.
 */

/** Whether the Map a drawing shows still places this Resource. */
export const placedOnShownMap = (
  surface: Pick<MapSurface, 'view'>,
  resourceId: ResourceId,
): boolean => Object.hasOwn(surface.view().selectedMap.map.positions, resourceId);

/**
 * How long {@link caretToCanvasOnceUndrawn} waits for the canvas to stop
 * drawing the removed nodes before it leaves the caret where it is.
 */
export const UNDRAWN_WATCH_MS = 2000;

/**
 * Once none of the nodes named by `nodeIds` is drawn on `canvas`, returns a
 * caret they dropped on `body` to the canvas. It watches the canvas alone, and
 * for at most {@link UNDRAWN_WATCH_MS}, or until the canvas has gone.
 *
 * The question returns the caret to the node that armed it while that node is
 * still connected, and the canvas can take the node out after the question has
 * closed, which drops the caret on `body`:
 * `space-resource-embedded-map.test.tsx` (`returns the caret to the drawn node
 * on Escape, and to a live element once Remove from Map takes it`) holds this
 * for a drawn Map, and `e2e/editing.spec.ts` (`Delete with a Resource
 * selected asks, then removes it and its Edges from this Map`) for the
 * canvas's own Map.
 */
export const caretToCanvasOnceUndrawn = (
  canvas: HTMLElement | null,
  nodeIds: readonly string[],
): void => {
  if (canvas === null || nodeIds.length === 0) return;
  const selectors = nodeIds.map((id) => `.react-flow__node[data-id="${CSS.escape(id)}"]`);
  const drawn = (): boolean =>
    selectors.some((selector) => canvas.querySelector(selector) !== null);
  const settle = (): boolean => {
    if (!canvas.isConnected) return true;
    if (drawn()) return false;
    if (document.activeElement === document.body) canvas.focus();
    return true;
  };
  if (settle()) return;
  // The observer's callback runs only after a later mutation, by which time
  // `timer` is set.
  const observer = new MutationObserver(() => {
    if (!settle()) return;
    observer.disconnect();
    clearTimeout(timer);
  });
  observer.observe(canvas, { childList: true, subtree: true });
  const timer = setTimeout(() => {
    observer.disconnect();
  }, UNDRAWN_WATCH_MS);
};
