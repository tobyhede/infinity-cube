import { describe, expect, it } from 'vitest';
import { branchOffset } from '../src/presenting-branch-offset';

describe('presenting branch offset', () => {
  it.each([
    [2, 1, 1],
    [0, 2, -2],
    [1, 1, 0],
    [0, -1, 1],
  ])('offsets branch %i from selected index %i', (index, selectedIndex, expected) => {
    expect(branchOffset(index, selectedIndex)).toBe(expected);
  });
});
