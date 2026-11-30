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

interface FramingPanMove {
  readonly kind: 'move';
  readonly pointerId: number;
  readonly point: MapPosition;
  readonly from: MapPosition;
  readonly to: MapPosition;
}

type FramingPanEvent =
  | { readonly kind: 'start'; readonly pan: FramingPan }
  | FramingPanMove
  | { readonly kind: 'release'; readonly pointerId: number };

export function framingPan(last: FramingPan, event: FramingPanMove): FramingPan;
export function framingPan(last: FramingPan | null, event: FramingPanEvent): FramingPan | null;
export function framingPan(last: FramingPan | null, event: FramingPanEvent): FramingPan | null {
  if (event.kind === 'start') return event.pan;
  const pan = framingPanForPointer(last, event.pointerId);
  if (pan === null) return last;
  if (event.kind === 'release') return null;
  const framing = panFramingBetween(pan.framing, event.from, event.to);
  return Object.is(event.point.x, pan.lastPoint.x) &&
    Object.is(event.point.y, pan.lastPoint.y) &&
    Object.is(framing.centreX, pan.framing.centreX) &&
    Object.is(framing.centreY, pan.framing.centreY)
    ? pan
    : { ...pan, lastPoint: event.point, framing };
}
