import type { CSSProperties } from 'react';

const EDGE_TOOLBAR_GAP = 14;

export function edgeToolbarPlacement(
  above: HTMLDivElement | null | undefined,
  height: number | null,
  y: number,
  zoom: number,
  style: CSSProperties | undefined,
) {
  if (above === undefined) return { y, alignY: 'center' as const, style };
  if (above === null || height === null) return null;

  // Keep the canvas-unit gap in the pointer area after EdgeToolbar cancels zoom.
  return {
    y: y - height / 2,
    alignY: 'bottom' as const,
    style: { ...style, paddingBottom: EDGE_TOOLBAR_GAP * zoom },
  };
}

export function observeToolbarAnchorHeight(
  anchor: HTMLDivElement | null | undefined,
  report: (height: number) => void,
): (() => void) | undefined {
  if (anchor == null) return;
  const measure = () => report(anchor.offsetHeight);
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(anchor);
  return () => observer.disconnect();
}
