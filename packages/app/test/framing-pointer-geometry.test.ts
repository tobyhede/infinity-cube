import { describe, expect, it } from 'vitest';
import {
  canStartFramingPan,
  framingPan,
  framingPanForPointer,
} from '../src/framing-pointer-geometry';
import type { FramingPan } from '../src/framing-pointer-geometry';
import { panFramingBetween, wheelFraming } from '../src/space-resource-framing';

const framing = { centreX: 100, centreY: 200, zoom: 2 };

describe('framing pointer geometry', () => {
  it('converts movement between Flow points into an authored pan', () => {
    expect(panFramingBetween(framing, { x: 30, y: 40 }, { x: 50, y: 20 })).toEqual({
      centreX: 90,
      centreY: 210,
      zoom: 2,
    });
  });

  it('zooms in for a negative wheel delta and out otherwise', () => {
    expect(wheelFraming(framing, -1)).toEqual({ ...framing, zoom: 2.2 });
    expect(wheelFraming(framing, 1).zoom).toBeCloseTo(2 / 1.1);
    expect(wheelFraming({ ...framing, zoom: 8 }, -1).zoom).toBe(8);
  });
});

describe('framing pan state', () => {
  const start: FramingPan = {
    pointerId: 42,
    embedNodeId: 'opened-space',
    lastPoint: { x: 100, y: 140 },
    framing,
  };
  const from = { x: 30, y: 40 };
  const to = { x: 50, y: 20 };

  it('accepts only a primary-button start on the authoring canvas', () => {
    expect(canStartFramingPan(0, true)).toBe(true);
    expect(canStartFramingPan(1, true)).toBe(false);
    expect(canStartFramingPan(0, false)).toBe(false);
    expect(framingPan(null, { kind: 'start', pan: start })).toBe(start);
  });

  it('moves the owning pointer and retains the last event point', () => {
    const point = { x: 120, y: 120 };
    expect(framingPan(start, { kind: 'move', pointerId: 42, point, from, to })).toEqual({
      ...start,
      lastPoint: point,
      framing: { centreX: 90, centreY: 210, zoom: 2 },
    });
  });

  it('keeps the same state when the pointer does not move or does not own the pan', () => {
    expect(
      framingPan(start, { kind: 'move', pointerId: 42, point: start.lastPoint, from, to: from }),
    ).toBe(start);
    expect(
      framingPan(start, { kind: 'move', pointerId: 43, point: start.lastPoint, from, to }),
    ).toBe(start);
  });

  it('lets only the owning pointer end the pan on the shared up and cancel path', () => {
    expect(framingPanForPointer(start, 42)).toBe(start);
    expect(framingPan(start, { kind: 'release', pointerId: 42 })).toBeNull();
    expect(framingPanForPointer(start, 43)).toBeNull();
    expect(framingPan(start, { kind: 'release', pointerId: 43 })).toBe(start);
  });
});
