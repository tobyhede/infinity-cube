import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { embeddedConnectionState } from '../src/embedded-connection-state';

describe('embedded connection state', () => {
  const from = { id: uuidSchema.parse('00000000-0000-4000-8000-000000000001') };
  const other = { id: uuidSchema.parse('00000000-0000-4000-8000-000000000002') };
  const open = { from, anchor: null };

  it('keeps an open connection when its source is still placed and allowed', () => {
    expect(embeddedConnectionState(open, true, [other, { ...from }])).toBe(open);
  });

  it('closes the connection when its source disappears or authoring is withdrawn', () => {
    expect(embeddedConnectionState(open, true, [other])).toBeNull();
    expect(embeddedConnectionState(open, false, [from])).toBeNull();
  });

  it('does not open a connection when none is active', () => {
    expect(embeddedConnectionState(null, true, [from])).toBeNull();
  });
});
