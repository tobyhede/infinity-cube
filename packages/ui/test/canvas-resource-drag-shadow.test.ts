import { describe, expect, it } from 'vitest';
import { block, declared } from './canvas-resource-stylesheet';

/**
 * A Shape's drag shadow, read off the stylesheet that declares it.
 *
 * This holds the declaration and not the drawing. jsdom paints nothing, and
 * Chromium draws the drag cleanly without the layer, so only a WebKit browser
 * suite could see the trail itself.
 */
describe("a dragged Shape's outline", () => {
  const outline = block(".canvas-resource[data-state='dragging'] .canvas-resource__outline");

  it('takes a layer of its own with its shadow, so WebKit leaves no trail of it', () => {
    expect(declared(outline, 'filter')).toBe('drop-shadow(var(--canvas-resource-shadow-dragging))');
    expect(declared(outline, 'will-change')).toBe('transform');
  });
});
