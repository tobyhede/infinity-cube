import { describe, expect, it } from 'vitest';
import { mapSurfaceFacts } from '../src/map-surface-facts';

describe('Map surface facts', () => {
  it('includes local drawing facts and exclusive work on any composed Space', () => {
    const facts = { presenting: false, spaceOnCanvas: true };
    const rendering = { hasResourcesOnCanvas: true, editingEmbeddedMap: false };
    expect(mapSurfaceFacts(facts, rendering, false, false, false)).toEqual({
      ...facts,
      editable: true,
      editingEmbeddedMap: false,
      replacingImage: false,
      editingSource: false,
    });
    expect(mapSurfaceFacts(facts, rendering, false, true, false).replacingImage).toBe(true);
    expect(mapSurfaceFacts(facts, rendering, true, false, false).replacingImage).toBe(true);
    expect(mapSurfaceFacts(facts, rendering, false, false, true).editingSource).toBe(true);
  });
});
