import { describe, expect, it } from 'vitest';
import { newResourcePreviewTransform } from '../src/new-resource-preview-geometry';

describe('new Resource preview geometry', () => {
  it.each([
    [1, 'translate(40px, 50px) scale(1)'],
    [0.5, 'translate(105px, 86.5px) scale(0.5)'],
    [2, 'translate(-90px, -23px) scale(2)'],
  ])('keeps the preview centred at scale %s', (scale, transform) => {
    expect(newResourcePreviewTransform({ x: 40, y: 50 }, scale)).toBe(transform);
  });
});
