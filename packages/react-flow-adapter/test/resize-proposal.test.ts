import { describe, expect, it } from 'vitest';
import { resizeMarkStyle, resizeProposal } from '../src/proportional-resize';

describe('resize proposal', () => {
  const start = { size: { width: 300, height: 150 }, pointer: { x: 20, y: 40 } };
  const next = { width: 240, height: 140 };
  const floor = { width: 240, height: 120 };

  it('takes the Flow size when there is no proportional gesture or pointer', () => {
    expect(resizeProposal(next, undefined, start.pointer, 2, floor)).toEqual(next);
    expect(resizeProposal(next, start, undefined, 2, floor)).toEqual(next);
  });

  it('uses the pointer delta adjusted for zoom, with proportional floors', () => {
    expect(resizeProposal(next, start, { x: 220, y: 40 }, 2, floor)).toEqual({
      width: 400,
      height: 200,
    });
    expect(resizeProposal(next, start, { x: -200, y: 40 }, 2, floor)).toEqual({
      width: 240,
      height: 120,
    });
  });
});

describe('resize mark', () => {
  it('compensates for zoom below one without shrinking above one', () => {
    expect(resizeMarkStyle(0.5)).toEqual({ right: '-8px', bottom: '-8px', scale: '2' });
    expect(resizeMarkStyle(2)).toEqual({ right: '-4px', bottom: '-4px', scale: '1' });
  });
});
