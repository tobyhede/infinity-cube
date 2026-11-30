import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { activeEdgeDraft, edgeControlState } from '../src/edge-control-state';
import type { EdgeDraft } from '../src/edge-authoring';

const graphId = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const from = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const to = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const edge = { from, to };
const title: EdgeDraft = { kind: 'title', graphId, edge };

describe('Edge control state', () => {
  it('gates a stale draft and hover before the store cancels authoring', () => {
    expect(activeEdgeDraft(false, title)).toBeNull();
    expect(edgeControlState(false, activeEdgeDraft(false, title), 'edge')).toEqual({
      editingTitle: null,
      hovered: null,
    });
  });

  it('shows only Title drafts as editing and retains the current hover', () => {
    expect(activeEdgeDraft(true, title)).toBe(title);
    expect(edgeControlState(true, title, 'edge')).toEqual({
      editingTitle: { graphId, edge },
      hovered: 'edge',
    });
    expect(edgeControlState(true, { kind: 'pointer-connect', from }, null).editingTitle).toBeNull();
  });
});
