import { describe, expect, it } from 'vitest';
import { canvasCentreAnchor } from '../src/canvas-centre-anchor';
import { RESOURCE_SIZE } from '../src/resource';

describe('canvas centre anchor', () => {
  it('undoes the live pan and zoom before centring the Resource', () => {
    expect(canvasCentreAnchor({ width: 800, height: 600, transform: [100, -100, 2] })).toEqual({
      x: 150 - RESOURCE_SIZE.width / 2,
      y: 200 - RESOURCE_SIZE.height / 2,
    });
  });

  it('uses unit scale if a viewport reports zero zoom', () => {
    expect(canvasCentreAnchor({ width: 800, height: 600, transform: [0, 0, 0] })).toEqual({
      x: 400 - RESOURCE_SIZE.width / 2,
      y: 300 - RESOURCE_SIZE.height / 2,
    });
  });
});
