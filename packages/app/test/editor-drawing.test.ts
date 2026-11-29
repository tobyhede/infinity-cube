import { describe, expect, it } from 'vitest';
import type { ResourceSize } from '@project/core';
import { editorResizeStart, previewEditorSize, resizedEditorSize } from '../src/editor-drawing';
import { visibleCanvas } from '../src/editor-in-view';

/** The Edit size a gesture of `requests` writes, from an editor drawn at `drawn`. */
function release(
  suggestedSize: ResourceSize,
  drawn: ResourceSize,
  visible: ResourceSize,
  requests: readonly ResourceSize[],
): ResourceSize | undefined {
  const start = editorResizeStart({ x: 0, y: 0 }, { x: 0, y: 0, size: drawn }, { suggestedSize });
  expect(start, 'an editor with an authored entry starts an editor resize').toBeDefined();
  if (start === undefined) return undefined;
  let preview = start.initial;
  for (const requested of requests) preview = previewEditorSize(start, requested, visible);
  return resizedEditorSize(start, preview);
}

describe('resizedEditorSize', () => {
  it('makes no Edit when a bottom-edge drag returns to its start on an editor narrower than Closed Size', () => {
    // The control's floor raises every width request to the Closed Size width.
    const editSize = release(
      { width: 120, height: 600 },
      { width: 120, height: 600 },
      { width: 300, height: 800 },
      [
        { width: 260, height: 650 },
        { width: 260, height: 600 },
      ],
    );

    expect(editSize).toBeUndefined();
  });

  it('keeps the uncapped width when a bottom-edge drag on a capped editor reports the width rounded', () => {
    const visible = visibleCanvas({ width: 1300, height: 700 }, 1.7);
    expect(visible, 'a measured canvas has a visible canvas').toBeDefined();
    if (visible === undefined) return;
    const suggestion = { width: 1200, height: 300 };
    const drawn = { width: visible.width, height: 300 };

    // The axis not being dragged arrives as the node's whole-pixel measured width.
    const editSize = release(suggestion, drawn, visible, [
      { width: Math.round(visible.width), height: 350 },
    ]);

    expect(editSize).toEqual({ width: 1200, height: 350 });
  });
});
