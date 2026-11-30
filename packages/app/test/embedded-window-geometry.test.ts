import { describe, expect, it } from 'vitest';
import { authoredPointInEmbeddedWindow, embeddedWindowRect } from '../src/embedded-window-geometry';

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
