import { describe, expect, it } from 'vitest';
import { sourceDrawingState, type Drawn } from '../src/view/source-drawing-state';
import type { SourceDrawing } from '../src/view/source-edited';

const failed: Drawn<SourceDrawing<string>> = {
  text: 'source',
  scheme: 'light',
  drawing: { state: 'failed', error: 'cannot draw' },
};
const kept: Drawn<SourceDrawing<string>> = {
  text: 'source',
  scheme: 'light',
  drawing: { state: 'drawn', drawn: 'cached' },
};
const input = { text: 'source', scheme: failed.scheme, kept, failed, atOnce: undefined };

describe('source drawing state', () => {
  it('prefers an immediate drawing and otherwise uses the matching cached drawing', () => {
    expect(sourceDrawingState({ ...input, atOnce: 'immediate' }).visible).toEqual({
      state: 'drawn',
      drawn: 'immediate',
    });
    expect(sourceDrawingState(input).visible).toBe(kept.drawing);
    expect(sourceDrawingState({ ...input, scheme: 'dark' }).visible).toEqual({ state: 'drawing' });
  });

  it('requests drawing only without an immediate answer or matching success', () => {
    expect(sourceDrawingState({ ...input, atOnce: '' }).drawText).toBeNull();
    expect(sourceDrawingState(input).drawText).toBeNull();
    expect(sourceDrawingState({ ...input, scheme: 'dark' }).drawText).toBe(input.text);
    expect(sourceDrawingState({ ...input, kept: null }).drawText).toBe(input.text);
  });

  it('retains a visible failure and clears it when the drawing is hidden', () => {
    const showing = sourceDrawingState({ ...input, kept: null });
    expect(showing.visible).toBe(failed.drawing);
    expect(showing.failed).toBe(failed);
    expect(sourceDrawingState({ ...input, text: null })).toEqual({
      failed: null,
      visible: null,
      drawText: null,
    });
  });
});
