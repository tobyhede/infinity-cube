import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { PluginGate } from './plugin-host/plugin-gate';
import {
  scheduleEditorDrawerReveal,
  type EditorDrawerRevealInputs,
} from './reveal-clear-of-editor-drawer';

/**
 * When a source edit begins, pans the canvas just clear of the Editor Drawer
 * (RD-87), once for each edit and the drawing that holds its Claim.
 *
 * It pans the drawing on this canvas that embeds the edit, the outermost of
 * the deepest Claim's embedding, and waits for a moving camera to come to rest
 * first, since setting the viewport stops a move part-way (`useKeepEditorInView`).
 * It measures a frame after the Editor Drawer's popup is given, against the
 * popup's parent, which holds its final place while the popup slides in
 * (`reveal-clear-of-editor-drawer.test.tsx`; `editing.spec.ts` › "Editing
 * pans the Resource just clear of the Editor Drawer on the left").
 */
export function useRevealClearOfEditorDrawer({
  canvas,
  popup,
  editId,
  gate,
  moving,
  getViewport,
  setViewport,
}: EditorDrawerRevealInputs & { readonly gate: Pick<PluginGate, 'getState' | 'subscribe'> }): void {
  const holder = useSyncExternalStore(gate.subscribe, () => gate.getState().holders.at(-1));
  const resource = holder?.[0]?.resource;
  const revealed = useRef<{ editId: string; resource: string } | undefined>(undefined);
  useEffect(
    () =>
      scheduleEditorDrawerReveal(
        { canvas, popup, editId, moving, getViewport, setViewport },
        resource,
        revealed,
      ),
    [canvas, popup, editId, resource, moving, getViewport, setViewport],
  );
}
