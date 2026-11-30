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

/** The owning pointer moved: pan the framing by the Flow distance it covered. */
export function moveFramingPan(
  pan: FramingPan,
  point: MapPosition,
  from: MapPosition,
  to: MapPosition,
): FramingPan {
  return { ...pan, lastPoint: point, framing: panFramingBetween(pan.framing, from, to) };
}
