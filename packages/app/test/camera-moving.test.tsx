import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useCameraMoving } from '../src/camera-moving';

const AT_REST = { x: 0, y: 0, zoom: 1 };

function track() {
  let viewport = AT_REST;
  const moved = (to: typeof AT_REST) => {
    viewport = to;
  };
  const hook = renderHook(() => useCameraMoving(() => viewport));
  return { hook, moved };
}

describe('whether the camera is moving', () => {
  it('moves from a move’s start until its end, where the camera rests', () => {
    const { hook, moved } = track();
    expect(hook.result.current.moving).toBe(false);
    act(() => hook.result.current.onMoveStart(null, AT_REST));
    expect(hook.result.current.moving).toBe(true);
    const zoomed = { x: 50, y: 40, zoom: 0.8 };
    moved(zoomed);
    act(() => hook.result.current.onMoveEnd(null, zoomed));
    expect(hook.result.current.moving).toBe(false);
  });

  it('still moves when an earlier move’s end arrives after the next move has moved the camera', () => {
    const { hook, moved } = track();
    const first = { x: 10, y: 10, zoom: 0.9 };
    act(() => hook.result.current.onMoveStart(null, AT_REST));
    moved(first);
    // The second press begins before React Flow reports the first move's end.
    act(() => hook.result.current.onMoveStart(null, first));
    moved({ x: 12, y: 11, zoom: 0.88 });
    act(() => hook.result.current.onMoveEnd(null, first));
    expect(hook.result.current.moving).toBe(true);
    const second = { x: 30, y: 25, zoom: 0.75 };
    moved(second);
    act(() => hook.result.current.onMoveEnd(null, second));
    expect(hook.result.current.moving).toBe(false);
  });
});
