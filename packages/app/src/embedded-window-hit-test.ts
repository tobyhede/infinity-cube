import type { MapPosition } from '@project/core';
import type { EmbeddedBounds } from './embedded-map';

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
