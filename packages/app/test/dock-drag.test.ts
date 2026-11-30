import { describe, expect, it } from 'vitest';
import { beginDockDrag, moveDockDrag } from '../src/dock-drag';

const bounds = {
  container: { left: 100, top: 50, right: 800, bottom: 600 },
  docked: { left: 300, top: 50, width: 120, height: 40 },
};

describe('Dock drag geometry', () => {
  it('keeps the initial state below the drag threshold', () => {
    const started = beginDockDrag(7, { x: 320, y: 70 }, bounds, { edge: 'top', along: 'center' });
    expect(started).toMatchObject({ x: 200, y: 0, offsetX: 20, offsetY: 20, moved: false });
    expect(moveDockDrag(started, { x: 321, y: 70 }, bounds)).toBe(started);
  });

  it('keeps the grab offset and finds the slot for the moved rectangle', () => {
    const started = beginDockDrag(7, { x: 320, y: 70 }, bounds, { edge: 'top', along: 'center' });
    const moved = moveDockDrag(started, { x: 120, y: 350 }, bounds);
    expect(moved).toMatchObject({
      x: 0,
      y: 280,
      moved: true,
      hint: { edge: 'left', along: 'center' },
    });
  });
});
