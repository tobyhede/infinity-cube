import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { canvasEditors, editingPluginBody } from '../src/canvas-editors';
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
const editor = { suggestedSize: { width: 300, height: 180 } };
const editors = new Map([
  [outer.key, editor],
  [inner.key, editor],
]);

describe('canvas editors', () => {
  it('returns drawn editors from the canvas occurrence, not another occurrence', () => {
    const nodes = [
      { data: { resourceId: outer.resource } },
      { data: { resourceId: inner.resource } },
    ];
    expect(canvasEditors(chain, editors, undefined, nodes)).toEqual(
      new Map([[outer.resource, editor]]),
    );
    expect(canvasEditors(chain, editors, [outer], nodes)).toEqual(
      new Map([[inner.resource, editor]]),
    );
    expect(canvasEditors(chain, editors, [outer], [])).toEqual(new Map());
  });

  it('does not treat a Claim lent to a Map as editing a Resource body', () => {
    expect(editingPluginBody(chain, new Set([outer.key]))).toBe(true);
    expect(editingPluginBody(chain, new Set([outer.key, inner.key]))).toBe(false);
  });
});
