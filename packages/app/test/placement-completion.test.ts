import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { placementCompletion } from '../src/placement-completion';

const resourceId = uuidSchema.parse('00000000-0000-4000-8000-000000000001');

describe('placement completion', () => {
  it('selects a completed Resource and requests focus only when asked', () => {
    expect(placementCompletion({ kind: 'completed' }, resourceId, true)).toEqual({
      selected: resourceId,
      message: null,
      continuation: { target: { kind: 'resource', resourceId }, select: false, then: 'focus' },
    });
    expect(placementCompletion({ kind: 'completed' }, resourceId, false).continuation).toBeNull();
  });

  it('reports a refusal without selecting a Resource or moving focus', () => {
    expect(
      placementCompletion(
        { kind: 'refused', refusal: { code: 'resource-title-required' } },
        resourceId,
        true,
      ),
    ).toEqual({
      selected: null,
      continuation: null,
      message: 'A Resource title is required.',
    });
  });
});
