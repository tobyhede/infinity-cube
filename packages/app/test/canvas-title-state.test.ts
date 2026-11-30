import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import {
  canvasTitleState,
  setCanvasTitleResource,
  type CanvasTitleState,
} from '../src/canvas-title-state';

const created = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const idle: CanvasTitleState = { editingResource: null, authoringEnabled: true, lastCreated: null };

describe('canvas Title state', () => {
  it('keeps identity without a change and clears an edit when authoring is withdrawn', () => {
    const editing = setCanvasTitleResource(idle, created);
    expect(canvasTitleState(editing, true, null, false)).toBe(editing);
    expect(canvasTitleState(editing, false, null, false)).toEqual({
      editingResource: null,
      authoringEnabled: false,
      lastCreated: null,
    });
  });

  it('names the newly requested Resource unless editing a body', () => {
    expect(canvasTitleState(idle, true, created, false).editingResource).toBe(created);
    const blocked = canvasTitleState(idle, true, created, true);
    expect(blocked.editingResource).toBeNull();
    expect(canvasTitleState(blocked, true, created, false)).toBe(blocked);
  });
});
