import { describe, expect, it } from 'vitest';
import { placementOffer } from '../src/placement-offer';

describe('placement offer', () => {
  const primary = { kind: 'markdown', label: 'First' };
  const offers = [
    primary,
    { kind: 'markdown', label: 'Second' },
    { kind: 'space', label: 'Space' },
  ];

  it('takes the first offer in plugin list order and leaves absent kinds unoffered', () => {
    expect(placementOffer(offers, 'markdown')).toBe(primary);
    expect(placementOffer(offers, 'image')).toBeUndefined();
  });
});
