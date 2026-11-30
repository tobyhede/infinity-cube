import type { MapPosition } from '@project/core';
import { panFramingBetween } from './space-resource-framing';
import type { SpaceResourceFraming } from './space-resource-framing';

export interface FramingPan {
  readonly pointerId: number;
  readonly embedNodeId: string;
  readonly lastPoint: MapPosition;
  readonly framing: SpaceResourceFraming;
}

export function canStartFramingPan(button: number, authorOnCanvas: boolean): boolean {
  return button === 0 && authorOnCanvas;
}

/** A different pointer may neither move nor release the pan. */
export function framingPanForPointer(pan: FramingPan | null, pointerId: number): FramingPan | null {
  return pan?.pointerId === pointerId ? pan : null;
}

/**
 * The pan after a pointer moves to the screen `point`, or `null` when that
 * pointer does not own the pan. An unmoved pointer keeps the same pan, and so
 * the same framing, which the embedding store skips rather than redraws.
 */
export function movedFramingPan(
  pan: FramingPan | null,
  pointerId: number,
  point: MapPosition,
  toFlow: (screen: MapPosition) => MapPosition,
): FramingPan | null {
  const owned = framingPanForPointer(pan, pointerId);
  if (owned === null) return null;
  if (Object.is(point.x, owned.lastPoint.x) && Object.is(point.y, owned.lastPoint.y)) {
    return owned;
  }
  return {
    ...owned,
    lastPoint: point,
    framing: panFramingBetween(owned.framing, toFlow(owned.lastPoint), toFlow(point)),
  };
}
