import { describe, expect, it } from 'vitest';
import { canvasPastePoint, drawnDropDestination } from '../src/canvas-drop-destination';

describe('canvas drop destination', () => {
  const drawing = { availability: { addResource: true } };

  it('uses an available drawing and refuses a stale drawing', () => {
    expect(drawnDropDestination('authoring', 1, drawing)).toEqual({ kind: 'drawn', drawing });
    expect(drawnDropDestination('authoring', 1, undefined)).toEqual({
      kind: 'refused',
      refusal: { code: 'drawn-map-unavailable' },
    });
  });

  it('keeps the specific refusal for inert and read-only drawings', () => {
    expect(drawnDropDestination('inert', 2, undefined)).toEqual({
      kind: 'refused',
      refusal: { code: 'drawn-map-nested' },
    });
    expect(drawnDropDestination('read-only', 1, drawing)).toEqual({
      kind: 'refused',
      refusal: { code: 'drawn-map-read-only' },
    });
  });

  it('uses the pointer or falls back to the visible centre for paste', () => {
    const rect = { left: 10, top: 20, width: 100, height: 40 };
    const pointer = { x: 5, y: 6 };
    expect(canvasPastePoint(pointer, rect)).toBe(pointer);
    expect(canvasPastePoint(null, rect)).toEqual({ x: 60, y: 40 });
  });
});
