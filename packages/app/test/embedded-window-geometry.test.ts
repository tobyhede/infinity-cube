import { describe, expect, it } from 'vitest';
import {
  authoredPointInEmbeddedWindow,
  embeddedWindowRect,
  pointInEmbeddedWindow,
  topmostEmbeddedWindow,
} from '../src/embedded-window-geometry';

describe('embedded window geometry', () => {
  const absolute = { x: 100, y: 200 };

  it('translates its bounds onto the canvas and floors inverted dimensions', () => {
    expect(embeddedWindowRect(absolute, { left: 3, top: 7, right: 43, bottom: 55 })).toEqual({
      x: 103,
      y: 207,
      width: 40,
      height: 48,
    });
    expect(embeddedWindowRect(absolute, { left: 3, top: 7, right: 1, bottom: 1 })).toEqual({
      x: 103,
      y: 207,
      width: 0,
      height: 0,
    });
  });

  it('undoes the window origin, pan and zoom before authoring a point', () => {
    expect(
      authoredPointInEmbeddedWindow({ x: 124, y: 232 }, absolute, {
        offset: { x: 4, y: -8 },
        zoom: 2,
      }),
    ).toEqual({ x: 10, y: 20 });
  });
});

const window = {
  absolute: { x: 10, y: 20 },
  bounds: { left: -2, top: 3, right: 5, bottom: 7 },
};

describe('embedded window hit testing', () => {
  it.each([
    [{ x: 8, y: 23 }, true],
    [{ x: 15, y: 27 }, true],
    [{ x: 7, y: 25 }, false],
    [{ x: 16, y: 25 }, false],
    [{ x: 10, y: 22 }, false],
    [{ x: 10, y: 28 }, false],
  ])('tests %o against inclusive translated bounds', (point, inside) => {
    expect(pointInEmbeddedWindow(point, window)).toBe(inside);
  });

  it('returns the last drawn window that contains the point', () => {
    const lastDrawn = { ...window };
    const elsewhere = { ...window, absolute: { x: 50, y: 50 } };
    expect(topmostEmbeddedWindow([window, lastDrawn, elsewhere], { x: 10, y: 25 })).toBe(lastDrawn);
    expect(topmostEmbeddedWindow([window, lastDrawn, elsewhere], { x: 0, y: 0 })).toBeUndefined();
  });
});
