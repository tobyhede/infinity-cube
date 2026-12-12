import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { editingPluginBody } from '../src/canvas-editors';
import type { ClaimChain } from '../src/plugin-host/claim-chain';

const outer = {
  resource: uuidSchema.parse('00000000-0000-4000-8000-000000000001'),
  key: Symbol('outer'),
};
const inner = {
  resource: uuidSchema.parse('00000000-0000-4000-8000-000000000002'),
  key: Symbol('inner'),
};
const chain: ClaimChain = { holders: [[outer], [outer, inner]], exclusive: null, releasing: [] };

describe('canvas editors', () => {
  it('does not treat a Claim lent to a Map as editing a Resource body', () => {
    expect(editingPluginBody(chain, new Set([outer.key]))).toBe(true);
    expect(editingPluginBody(chain, new Set([outer.key, inner.key]))).toBe(false);
  });
});
