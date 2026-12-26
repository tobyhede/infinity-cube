import { describe, expect, it } from 'vitest';
import { CANONICAL_DECIMAL, REVISION_CEILING } from '../src/revision-codec';

describe('the canonical form of a revision', () => {
  it.each(['0', '1', '42', '9223372036854775807'])('accepts %s', (value) => {
    expect(CANONICAL_DECIMAL.test(value)).toBe(true);
  });

  it.each(['007', '+1', '1.0', '-1', '', ' 1', '1e3', '0x1', '1_000', '00', '9'.repeat(20)])(
    'refuses %j',
    (value) => {
      expect(CANONICAL_DECIMAL.test(value)).toBe(false);
    },
  );

  it('is as wide as the ceiling, which only the ceiling check bounds', () => {
    expect(REVISION_CEILING.toString()).toBe('9223372036854775807');
    expect(CANONICAL_DECIMAL.test((REVISION_CEILING + 1n).toString())).toBe(true);
  });
});
