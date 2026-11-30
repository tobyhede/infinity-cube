import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { edgeGestureAction } from '../src/edge-authoring';

describe('Edge gesture action', () => {
  const from = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
  const to = uuidSchema.parse('00000000-0000-4000-8000-000000000002');

  it('offers a connection only when both ends resolve to Resources', () => {
    expect(edgeGestureAction(from, to)).toEqual({ kind: 'connect', from, to });
    expect(edgeGestureAction(from, undefined)).toBeNull();
    expect(edgeGestureAction(undefined, to)).toBeNull();
  });
});
