import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Viewport } from '@xyflow/react';
import type { EditorDrawerFrame } from '@project/ui';
import {
  revealClearOfEditorDrawer,
  type EditorDrawerReveal,
} from './reveal-clear-of-editor-drawer';
import { outermostOfDeepest } from './plugin-host/claim-chain';
import type { PluginGate } from './plugin-host/plugin-gate';

/** The first match of `selector` drawn by `canvas` itself, not by a Map drawn inside it. */
function ownElement(canvas: HTMLElement, selector: string): Element | undefined {
  for (const element of canvas.querySelectorAll(selector)) {
    if (element.closest('.react-flow') === canvas) return element;
  }
  return undefined;
}

/**
 * When a source edit begins, pans the canvas just clear of the Editor Drawer
 * (RD-87), as `revealClearOfEditorDrawer` decides.
 *
 * It pans the drawing on this canvas that embeds the edit, the outermost of
 * the deepest Claim's embedding, and waits for a moving camera to come to rest
 * first, since setting the viewport stops a move part-way (`useKeepEditorInView`).
 * It measures a frame after the Editor Drawer reports its frame, which holds
 * its final place while the drawer slides in
 * (`reveal-clear-of-editor-drawer.test.tsx`; `editing.spec.ts` › "Editing
 * pans the Resource just clear of the Editor Drawer on the left").
 */
export function useRevealClearOfEditorDrawer({
  canvas,
  editorDrawer,
  editId,
  gate,
  moving,
  getViewport,
  setViewport,
}: {
  /** This canvas's React Flow element. */
  readonly canvas: { readonly current: HTMLElement | null };
  /** Where the Editor Drawer is docked while an edit is open, else null. */
  readonly editorDrawer: EditorDrawerFrame | null;
  /** The selected edit's id: a new one begins a new reveal. */
  readonly editId: string | undefined;
  readonly gate: Pick<PluginGate, 'getState' | 'subscribe'>;
  /** That the camera is part-way through a move (`useCameraMoving`). */
  readonly moving: boolean;
  readonly getViewport: () => Viewport;
  readonly setViewport: (viewport: Viewport) => Promise<boolean>;
}): void {
  const resource = useSyncExternalStore(gate.subscribe, () => outermostOfDeepest(gate.getState()));
  const revealed = useRef<EditorDrawerReveal | undefined>(undefined);
  const docked = editorDrawer?.element;
  const side = editorDrawer?.side;
  useEffect(() => {
    const element = canvas.current;
    if (!element || !docked || !side || editId === undefined || resource === undefined || moving)
      return;
    const frame = requestAnimationFrame(() => {
      const key = CSS.escape(resource);
      const drawn = ownElement(element, `.react-flow__node[data-id="${key}"]`);
      const toolbar = ownElement(element, `[data-resource-rail-for="${key}"]`);
      const measured =
        drawn && toolbar
          ? {
              canvas: element.getBoundingClientRect(),
              editorDrawer: docked.getBoundingClientRect(),
              resource: drawn.getBoundingClientRect(),
              toolbar: toolbar.getBoundingClientRect(),
            }
          : undefined;
      const next = revealClearOfEditorDrawer(
        revealed.current,
        { editId, resource, side },
        measured,
      );
      revealed.current = next.revealed;
      if (next.pan === undefined) return;
      const view = getViewport();
      void setViewport({ ...view, x: view.x + next.pan });
    });
    return () => cancelAnimationFrame(frame);
  }, [canvas, docked, side, editId, resource, moving, getViewport, setViewport]);
}
