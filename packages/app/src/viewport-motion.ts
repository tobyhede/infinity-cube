import type { Viewport } from '@xyflow/react';

export function viewportStillMoving(current: Viewport, ended: Viewport): boolean {
  return current.x !== ended.x || current.y !== ended.y || current.zoom !== ended.zoom;
}
