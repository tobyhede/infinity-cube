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
