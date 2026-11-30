import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { addressedResourceAction } from '../src/addressed-resource-action';

describe('addressed Resource action', () => {
  it('clears selection without an address and reveals the Resource an address names', () => {
    const resourceId = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
    expect(addressedResourceAction(null)).toEqual({ kind: 'clear' });
    expect(addressedResourceAction(resourceId)).toEqual({ kind: 'reveal', resourceId });
  });
});
