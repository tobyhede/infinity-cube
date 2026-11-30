import type { MapPosition } from '@project/core';
import { centredAnchor } from './resource';

interface CanvasViewport {
  readonly width: number;
  readonly height: number;
  readonly transform: readonly [panX: number, panY: number, zoom: number];
}

export function canvasCentreAnchor({ width, height, transform }: CanvasViewport): MapPosition {
  const [panX, panY, zoom] = transform;
  // A zero zoom would place the Resource at Infinity.
  const scale = zoom === 0 ? 1 : zoom;
  return centredAnchor({ x: (-panX + width / 2) / scale, y: (-panY + height / 2) / scale });
}
