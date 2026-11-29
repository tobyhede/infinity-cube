import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { uuidSchema } from '@project/core';
import type { EditorToShow } from '../src/editor-in-view';
import { useKeepEditorInView } from '../src/keep-editor-in-view';

const RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const AREA = { width: 1000, height: 800 };
const VISIBLE = { width: 904, height: 704 };

/** An editor at the bottom-right of the visible canvas, reaching past it. */
const PAST: EditorToShow = {
  resourceId: RESOURCE,
  rect: { x: 600, y: 500, width: 500, height: 400 },
};

function camera() {
  const viewport = { x: 0, y: 0, zoom: 1 };
  return {
    getViewport: () => viewport,
    setViewport: vi.fn((_next: { x: number; y: number; zoom: number }) => Promise.resolve(true)),
  };
}

interface Props {
  readonly editor: EditorToShow | undefined;
  readonly visibleCanvas: typeof VISIBLE | undefined;
  readonly moving?: boolean;
}

function keepInView(flow: ReturnType<typeof camera>) {
  const initialProps: Props = { editor: undefined, visibleCanvas: VISIBLE };
  return renderHook(
    ({ editor, visibleCanvas, moving = false }: Props) => {
      useKeepEditorInView({ editor, visibleCanvas, moving, area: AREA, ...flow });
    },
    { initialProps },
  );
}

describe('applying the pan to keep an editor in view (ADR 0178)', () => {
  it('pans the least distance when an edit begins that reaches past the visible canvas', () => {
    const flow = camera();
    const { rerender } = keepInView(flow);
    expect(flow.setViewport).not.toHaveBeenCalled();
    rerender({ editor: PAST, visibleCanvas: VISIBLE });
    expect(flow.setViewport.mock.calls).toEqual([[{ x: -148, y: -148, zoom: 1 }]]);
  });

  it('waits for a moving camera to come to rest, then pans from where it rests', () => {
    const flow = camera();
    const { rerender } = keepInView(flow);
    rerender({
      editor: { resourceId: RESOURCE, rect: { x: 100, y: 100, width: 300, height: 200 } },
      visibleCanvas: VISIBLE,
    });
    rerender({ editor: PAST, visibleCanvas: VISIBLE });
    // A zoom changes the visible canvas on every frame of its move; a pan then would cut it short.
    rerender({ editor: PAST, visibleCanvas: { width: 850, height: 650 }, moving: true });
    rerender({ editor: PAST, visibleCanvas: { width: 800, height: 600 }, moving: true });
    expect(flow.setViewport).not.toHaveBeenCalled();
    rerender({ editor: PAST, visibleCanvas: { width: 800, height: 600 }, moving: false });
    expect(flow.setViewport.mock.calls).toEqual([[{ x: -148, y: -148, zoom: 1 }]]);
  });

  it('waits for a moving camera before panning to an edit that begins', () => {
    const flow = camera();
    const { rerender } = keepInView(flow);
    rerender({ editor: PAST, visibleCanvas: VISIBLE, moving: true });
    expect(flow.setViewport).not.toHaveBeenCalled();
    rerender({ editor: PAST, visibleCanvas: VISIBLE, moving: false });
    expect(flow.setViewport).toHaveBeenCalledTimes(1);
  });
});
