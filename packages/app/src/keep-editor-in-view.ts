import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { OnMove, Viewport } from '@xyflow/react';
import { resourceSize, type ResourceId, type ResourceSize } from '@project/core';
import type { Placement } from '@project/graph';
import { leastPanToShow } from './visible-canvas-cap';

/** What the camera last showed an editor for: the editor and the cap it was drawn at. */
export interface EditorShown {
  readonly resourceId: ResourceId;
  readonly cap: ResourceSize;
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface EditorToShow {
  readonly resourceId: ResourceId;
  /** The editor's drawn rect, in Map coordinates. */
  readonly rect: Rect;
}

/**
 * The first editor `drawn` places, at the rect it is drawn at, or none.
 */
export function editorToShow(
  drawn: Placement,
  editors: ReadonlyMap<ResourceId, unknown>,
): EditorToShow | undefined {
  for (const resourceId of editors.keys()) {
    const at = drawn.get(resourceId);
    if (at !== undefined) return { resourceId, rect: { x: at.x, y: at.y, ...resourceSize(at) } };
  }
  return undefined;
}

/** What `panToEditor` decides: what the camera now shows, and the pan, if any. */
export interface EditorPan {
  readonly shown: EditorShown | undefined;
  readonly pan?: { readonly x: number; readonly y: number };
}

/**
 * Whether the camera pans to an editor, and by how much (ADR 0182): only when
 * an edit begins or the cap changes, so a resize or a drag of the editor,
 * which changes its rect alone, never pans. `shown` is what the camera showed
 * last; the answer carries what it shows now.
 */
export function panToEditor(
  shown: EditorShown | undefined,
  editor: EditorToShow | undefined,
  cap: ResourceSize | undefined,
  viewport: Viewport,
  area: ResourceSize,
): EditorPan {
  if (editor === undefined || cap === undefined) return { shown: undefined };
  if (
    shown?.resourceId === editor.resourceId &&
    shown.cap.width === cap.width &&
    shown.cap.height === cap.height
  )
    return { shown };
  const pan = leastPanToShow(editor.rect, viewport, area);
  const next = { resourceId: editor.resourceId, cap };
  return pan.x === 0 && pan.y === 0 ? { shown: next } : { shown: next, pan };
}

/**
 * Pans the camera the least distance that shows `editor` when an edit begins
 * and when `cap` changes (`panToEditor`), once the camera is at rest. A pan is
 * not an Edit.
 *
 * A pan sets the viewport at once, which stops a camera move part-way, and a
 * zoom changes the cap on every frame of its move: so while the camera moves
 * nothing is decided, and the edit or cap change is answered when it rests.
 */
export function useKeepEditorInView({
  editor,
  cap,
  moving,
  area,
  getViewport,
  setViewport,
}: {
  readonly editor: EditorToShow | undefined;
  /** The visible canvas cap, absent while the canvas is not measured. */
  readonly cap: ResourceSize | undefined;
  /** That the camera is part-way through a move: a zoom, a pan or a fit. */
  readonly moving: boolean;
  readonly area: ResourceSize;
  readonly getViewport: () => Viewport;
  readonly setViewport: (viewport: Viewport) => Promise<boolean>;
}): void {
  const shown = useRef<EditorShown | undefined>(undefined);
  useEffect(() => {
    if (moving) return;
    const viewport = getViewport();
    const decided = panToEditor(shown.current, editor, cap, viewport, area);
    shown.current = decided.shown;
    if (decided.pan === undefined) return;
    void setViewport({
      x: viewport.x + decided.pan.x,
      y: viewport.y + decided.pan.y,
      zoom: viewport.zoom,
    });
  }, [editor, cap, moving, area, getViewport, setViewport]);
}

/**
 * Whether the camera is part-way through a move, from React Flow's move start
 * and end, for `useKeepEditorInView`.
 *
 * Held outside React state and read through `useSyncExternalStore`, as React
 * Flow's transform is, so a move's start and its first frame are drawn in one
 * render: in React state the start would land a render after the frame that
 * changed the cap. React Flow reports a move's end a task later, so an end
 * that arrives after the next move has begun and moved the camera is that
 * earlier move's, and the camera is still moving.
 */
export function useCameraMoving(getViewport: () => Viewport): {
  readonly moving: boolean;
  readonly onMoveStart: OnMove;
  readonly onMoveEnd: OnMove;
} {
  const [motion] = useState(() => {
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
  });
  const moving = useSyncExternalStore(motion.subscribe, motion.get);
  const onMoveStart = useCallback<OnMove>(() => motion.set(true), [motion]);
  const onMoveEnd = useCallback<OnMove>(
    (_event, ended) => {
      const now = getViewport();
      motion.set(now.x !== ended.x || now.y !== ended.y || now.zoom !== ended.zoom);
    },
    [motion, getViewport],
  );
  return { moving, onMoveStart, onMoveEnd };
}
