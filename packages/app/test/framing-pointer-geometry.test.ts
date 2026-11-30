import { describe, expect, it } from 'vitest';
import {
  canStartFramingPan,
  framingPanForPointer,
  movedFramingPan,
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

  it('accepts only a primary-button start on the authoring canvas', () => {
    expect(canStartFramingPan(0, true)).toBe(true);
    expect(canStartFramingPan(1, true)).toBe(false);
    expect(canStartFramingPan(0, false)).toBe(false);
  });

  // Screen points map to Flow points by this projection: half the screen distance.
  const toFlow = ({ x, y }: { x: number; y: number }) => ({ x: x / 2, y: y / 2 });

  it('moves the pan by the Flow distance and retains the last screen point', () => {
    const point = { x: 140, y: 100 };
    expect(movedFramingPan(start, 42, point, toFlow)).toEqual({
      ...start,
      lastPoint: point,
      framing: { centreX: 90, centreY: 210, zoom: 2 },
    });
  });

  it('keeps the same pan when the pointer has not moved, so the store skips the draft', () => {
    expect(movedFramingPan(start, 42, { ...start.lastPoint }, toFlow)).toBe(start);
  });

  it('ignores a move from a pointer that does not own the pan', () => {
    expect(movedFramingPan(start, 43, { x: 140, y: 100 }, toFlow)).toBeNull();
    expect(movedFramingPan(null, 42, { x: 140, y: 100 }, toFlow)).toBeNull();
  });

  it('lets only the owning pointer move or end the pan', () => {
    expect(framingPanForPointer(start, 42)).toBe(start);
    expect(framingPanForPointer(start, 43)).toBeNull();
    expect(framingPanForPointer(null, 42)).toBeNull();
  });
});
