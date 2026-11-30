import type { MapPosition } from '@project/core';
import { RESOURCE_SIZE } from './resource';

interface CanvasViewport {
  readonly width: number;
  readonly height: number;
  readonly transform: readonly [panX: number, panY: number, zoom: number];
}

/** The top-left of a collapsed Resource centred on a point, in that point's units. */
export function centredAnchor(point: MapPosition): MapPosition {
  return {
    x: point.x - RESOURCE_SIZE.width / 2,
    y: point.y - RESOURCE_SIZE.height / 2,
  };
}

export function canvasCentreAnchor({ width, height, transform }: CanvasViewport): MapPosition {
  const [panX, panY, zoom] = transform;
  // A zero zoom would place the Resource at Infinity.
  const scale = zoom === 0 ? 1 : zoom;
  return centredAnchor({ x: (-panX + width / 2) / scale, y: (-panY + height / 2) / scale });
}
