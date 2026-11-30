import { useEffect, useRef } from 'react';
import type { Viewport } from '@xyflow/react';
import type { ResourceSize } from '@project/core';
import { panToShowEditor, type EditorShown, type EditorToShow } from './editor-in-view';

/**
 * Applies `panToShowEditor` to the canvas camera once it is at rest: it holds
 * what the camera last showed and sets the viewport by the pan decided.
 *
 * A pan sets the viewport at once, which stops a camera move part-way, and a
 * zoom changes the visible canvas on every frame of its move: so while the
 * camera moves nothing is decided, and the edit or the change is answered when
 * it rests (`editing.spec.ts` › "An Edit size larger than the canvas draws
 * capped and in view, and stays stored" holds the zoom's whole step).
 */
export function useKeepEditorInView({
  editor,
  visibleCanvas,
  moving,
  area,
  getViewport,
  setViewport,
}: {
  readonly editor: EditorToShow | undefined;
  /** The visible canvas the editor was drawn within, absent while the canvas is not measured. */
  readonly visibleCanvas: ResourceSize | undefined;
  /** That the camera is part-way through a move (`useCameraMoving`). */
  readonly moving: boolean;
  readonly area: ResourceSize;
  readonly getViewport: () => Viewport;
  readonly setViewport: (viewport: Viewport) => Promise<boolean>;
}): void {
  const shown = useRef<EditorShown | undefined>(undefined);
  useEffect(() => {
    if (moving) return;
    const viewport = getViewport();
    const decided = panToShowEditor(shown.current, editor, visibleCanvas, viewport, area);
    shown.current = decided.shown;
    if (decided.pan === undefined) return;
    void setViewport({
      x: viewport.x + decided.pan.x,
      y: viewport.y + decided.pan.y,
      zoom: viewport.zoom,
    });
  }, [editor, visibleCanvas, moving, area, getViewport, setViewport]);
}
