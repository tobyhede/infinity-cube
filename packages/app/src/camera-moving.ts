import { useCallback, useState, useSyncExternalStore } from 'react';
import type { OnMove, Viewport } from '@xyflow/react';
import { viewportStillMoving } from './viewport-motion';

/** Whether the camera moves, and the React Flow move handlers that say so. */
export interface CameraMoving {
  readonly moving: boolean;
  readonly onMoveStart: OnMove;
  readonly onMoveEnd: OnMove;
}

/**
 * Whether the camera is part-way through a move, from React Flow's move start
 * and end, for `useKeepEditorInView`.
 *
 * Held outside React state and read through `useSyncExternalStore`, as React
 * Flow's transform is, so a move's start and its first frame are drawn in one
 * render: in React state the start lands a render after the frame that
 * changed the visible canvas, and the zoom is cut short (`editing.spec.ts` › "An Edit
 * size larger than the canvas draws capped and in view, and stays stored"
 * fails that way). React Flow reports a move's end a task later, so an end
 * that arrives after the next move has begun and moved the camera is that
 * earlier move's, and the camera is still moving (`camera-moving.test.tsx`).
 */
export function useCameraMoving(getViewport: () => Viewport): CameraMoving {
  const [motion] = useState(createMotionObservation);
  const moving = useSyncExternalStore(motion.subscribe, motion.get);
  const onMoveStart = useCallback<OnMove>(() => motion.set(true), [motion]);
  const onMoveEnd = useCallback<OnMove>(
    (_event, ended) => {
      motion.set(viewportStillMoving(getViewport(), ended));
    },
    [motion, getViewport],
  );
  return { moving, onMoveStart, onMoveEnd };
}

function createMotionObservation() {
  let moving = false;
  const listeners = new Set<() => void>();
  return {
    get: () => moving,
    set: (next: boolean) => {
      if (next === moving) return;
      moving = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
