import type { ReactFlowState } from '@xyflow/react';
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

export interface ToolbarSize {
  readonly width: number;
  readonly height: number;
}

export function clearEdgeToolbarOfHandles(
  state: ReactFlowState,
  x: number,
  position: ReturnType<typeof edgeToolbarPlacement>,
  size: ToolbarSize | null,
): number | null {
  if (position === null || size === null || !state.nodesConnectable) return null;
  const zoom = state.transform[2];
  const halfWidth = size.width / zoom / 2;
  const contentHeight = size.height / zoom;
  const height = contentHeight + (position.alignY === 'bottom' ? EDGE_TOOLBAR_GAP : 0);
  const initialBottom = position.y + (position.alignY === 'center' ? height / 2 : 0);
  const handles = startHandlesAcross(state, x - halfWidth, x + halfWidth);
  let bottom = initialBottom;
  for (const handle of handles) {
    if (handle.top < bottom && handle.bottom > bottom - height) {
      bottom = handle.top - 1 / zoom;
    }
  }
  return position.y + bottom - initialBottom;
}

function startHandlesAcross(state: ReactFlowState, left: number, right: number) {
  const handles: { top: number; bottom: number }[] = [];
  for (const node of state.nodeLookup.values()) {
    if (node.hidden || node.connectable === false || node.type !== 'resource') continue;
    const { positionAbsolute, handleBounds } = node.internals;
    for (const handle of handleBounds?.source ?? []) {
      const x = positionAbsolute.x + handle.x;
      if (x >= right || x + handle.width <= left) continue;
      const top = positionAbsolute.y + handle.y;
      handles.push({ top, bottom: top + handle.height });
    }
  }
  return handles.sort((a, b) => b.top - a.top);
}

export function observeToolbarSize(
  element: HTMLDivElement | null | undefined,
  report: (size: ToolbarSize) => void,
): (() => void) | undefined {
  if (element == null) return;
  const measure = () => report({ width: element.offsetWidth, height: element.offsetHeight });
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(element);
  return () => observer.disconnect();
}

export function applyEdgeToolbarVisibility({
  toolbar,
  connecting,
  wasConnecting,
  measured,
  idleVisibility,
  onWithdraw,
}: {
  readonly toolbar: HTMLElement | null;
  readonly connecting: boolean;
  readonly wasConnecting: boolean;
  readonly measured: boolean;
  readonly idleVisibility: CSSProperties['visibility'];
  readonly onWithdraw: (toolbar: HTMLElement) => void;
}): boolean {
  if (toolbar === null) return wasConnecting;
  if (connecting && !wasConnecting) onWithdraw(toolbar);
  toolbar.style.visibility = connecting || !measured ? 'hidden' : (idleVisibility ?? '');
  return connecting;
}
