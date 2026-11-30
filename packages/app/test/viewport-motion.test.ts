import { describe, expect, it } from 'vitest';
import { viewportStillMoving } from '../src/viewport-motion';

describe('viewport motion', () => {
  it('stays moving when the live viewport differs from the completed move', () => {
    const ended = { x: 10, y: 20, zoom: 2 };
    expect(viewportStillMoving({ ...ended }, ended)).toBe(false);
    expect(viewportStillMoving({ ...ended, x: 20 }, ended)).toBe(true);
    expect(viewportStillMoving({ ...ended, y: 30 }, ended)).toBe(true);
    expect(viewportStillMoving({ ...ended, zoom: 1 }, ended)).toBe(true);
  });
});
