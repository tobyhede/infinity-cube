import type { MapPosition, ResourceSize } from '@project/core';
import type { EmbeddedBounds } from './embedded-map';
import { authoredFromDrawn } from './space-resource-framing';

export function embeddedWindowRect(
  absolute: MapPosition,
  bounds: EmbeddedBounds,
): MapPosition & ResourceSize {
  return {
    x: absolute.x + bounds.left,
    y: absolute.y + bounds.top,
    width: Math.max(0, bounds.right - bounds.left),
    height: Math.max(0, bounds.bottom - bounds.top),
  };
}

interface WindowProjection {
  readonly offset: MapPosition;
  readonly zoom: number;
}

export function authoredPointInEmbeddedWindow(
  point: MapPosition,
  absolute: MapPosition,
  camera: WindowProjection,
): MapPosition {
  return authoredFromDrawn(
    { x: point.x - absolute.x, y: point.y - absolute.y },
    camera.offset,
    camera.zoom,
  );
}

interface EmbeddedWindow {
  readonly absolute: MapPosition;
  readonly bounds: EmbeddedBounds;
}

export function pointInEmbeddedWindow(
  point: MapPosition,
  { absolute, bounds }: EmbeddedWindow,
): boolean {
  return (
    point.x >= absolute.x + bounds.left &&
    point.x <= absolute.x + bounds.right &&
    point.y >= absolute.y + bounds.top &&
    point.y <= absolute.y + bounds.bottom
  );
}

export function topmostEmbeddedWindow<T extends EmbeddedWindow>(
  windows: readonly T[],
  point: MapPosition,
): T | undefined {
  return windows.findLast((window) => pointInEmbeddedWindow(point, window));
}
