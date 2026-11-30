import { describe, expect, it } from 'vitest';
import { pointInEmbeddedWindow, topmostEmbeddedWindow } from '../src/embedded-window-hit-test';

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
