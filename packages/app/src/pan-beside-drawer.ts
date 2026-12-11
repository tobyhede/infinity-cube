import type { Viewport } from '@xyflow/react';
import type { Embedding } from './plugin-host/claim-chain';

type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** Closest translation that fits the drawing, or shows as much of it as fits. */
function shift(start: number, end: number, near: number, far: number): number {
  const a = near - start;
  const b = far - end;
  return Math.max(Math.min(a, b), Math.min(0, Math.max(a, b)));
}

export function panBesideDrawer(
  canvas: Bounds,
  drawer: Bounds,
  side: string | undefined,
  resource: Bounds,
  toolbar: Bounds,
) {
  const left = side === 'left' ? drawer.right : canvas.left;
  const right = side === 'right' ? drawer.left : canvas.right;
  if (right <= left || drawer.right <= drawer.left) return { x: 0, y: 0 };
  return {
    x: shift(
      Math.min(resource.left, toolbar.left),
      Math.max(resource.right, toolbar.right),
      left,
      right,
    ),
    y: shift(
      Math.min(resource.top, toolbar.top),
      Math.max(resource.bottom, toolbar.bottom),
      canvas.top,
      canvas.bottom,
    ),
  };
}

export function revealBesideDrawer(
  canvas: HTMLElement | null,
  drawerPopup: HTMLElement | null | undefined,
  holder: Embedding | undefined,
  getViewport: () => Viewport,
  setViewport: (viewport: Viewport) => Promise<boolean>,
) {
  if (!drawerPopup || !canvas || holder?.length !== 1) return;
  const id = holder[0]?.resource;
  if (!id) return;
  const frame = requestAnimationFrame(() => {
    const key = CSS.escape(id);
    const resource = canvas.querySelector(`.react-flow__node[data-id="${key}"]`);
    const rail = canvas.querySelector(`[data-resource-rail-for="${key}"]`);
    // The panel is stationary while its popup slides into place.
    const panel = drawerPopup.parentElement;
    if (!resource || !rail || !panel) return;
    const pan = panBesideDrawer(
      canvas.getBoundingClientRect(),
      panel.getBoundingClientRect(),
      drawerPopup.dataset['side'],
      resource.getBoundingClientRect(),
      rail.getBoundingClientRect(),
    );
    if (pan.x === 0 && pan.y === 0) return;
    const view = getViewport();
    void setViewport({ ...view, x: view.x + pan.x, y: view.y + pan.y });
  });
  return () => cancelAnimationFrame(frame);
}
