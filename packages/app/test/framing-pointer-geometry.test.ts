import { describe, expect, it } from 'vitest';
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
