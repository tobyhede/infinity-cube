import type { MapPosition } from '@project/core';
import type { CanvasGestureRefusal } from './authoring-refusal';
import { drawnDropRefusal, type MapSurfacePolicy } from './map-surface-policy';

interface DrawnDropSurface {
  readonly availability: { readonly addResource: boolean };
}

type DrawnDropDestination<T> =
  | { readonly kind: 'refused'; readonly refusal: CanvasGestureRefusal }
  | { readonly kind: 'drawn'; readonly drawing: T };

export function drawnDropDestination<T extends DrawnDropSurface>(
  policy: MapSurfacePolicy,
  depth: number,
  drawing: T | undefined,
): DrawnDropDestination<T> {
  const refusal = drawnDropRefusal(policy, depth, drawing?.availability.addResource === true);
  if (refusal !== null || drawing === undefined) {
    return { kind: 'refused', refusal: refusal ?? { code: 'drawn-map-unavailable' } };
  }
  return { kind: 'drawn', drawing };
}

interface CanvasScreenRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export function canvasPastePoint(pointer: MapPosition | null, rect: CanvasScreenRect): MapPosition {
  return pointer ?? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}
