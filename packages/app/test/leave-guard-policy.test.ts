import { describe, expect, it } from 'vitest';
import { needsLeaveGuard } from '../src/leave-guard-policy';

describe('leave guard policy', () => {
  it('does not guard a settled Space unless an image is being replaced', () => {
    expect(needsLeaveGuard('settled', false)).toBe(false);
    expect(needsLeaveGuard('settled', true)).toBe(true);
    expect(needsLeaveGuard('pending', false)).toBe(true);
  });
});
