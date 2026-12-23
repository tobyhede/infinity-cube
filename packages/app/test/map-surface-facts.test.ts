import { describe, expect, it } from 'vitest';
import { mapSurfaceFacts } from '../src/map-surface-facts';

describe('Map surface facts', () => {
  it('includes local drawing facts and exclusive work on any composed Space', () => {
    const facts = { presenting: false, spaceOnCanvas: true };
    const rendering = { hasResourcesOnCanvas: true, editingEmbeddedMap: false };
    const idle = { ownReplacement: false, anyReplacement: false, editingSource: false };
    expect(mapSurfaceFacts(facts, rendering, idle)).toEqual({
      ...facts,
      editable: true,
      editingEmbeddedMap: false,
      replacingImage: false,
      editingSource: false,
    });
    const any = { ...idle, anyReplacement: true };
    expect(mapSurfaceFacts(facts, rendering, any).replacingImage).toBe(true);
    const own = { ...idle, ownReplacement: true };
    expect(mapSurfaceFacts(facts, rendering, own).replacingImage).toBe(true);
    const editing = { ...idle, editingSource: true };
    expect(mapSurfaceFacts(facts, rendering, editing).editingSource).toBe(true);
  });
});
