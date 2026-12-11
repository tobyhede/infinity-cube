import { useEffect, useRef, useSyncExternalStore } from 'react';
import { outermostOfDeepest } from './plugin-host/claim-chain';
import type { PluginGate } from './plugin-host/plugin-gate';
import {
  scheduleEditorDrawerReveal,
  type EditorDrawerReveal,
  type EditorDrawerRevealInputs,
} from './reveal-clear-of-editor-drawer';

/**
 * When a source edit begins, pans the canvas just clear of the Editor Drawer
 * (RD-87), once for each edit and the drawing that holds its Claim, as
 * `scheduleEditorDrawerReveal` measures and decides.
 *
 * It pans the drawing on this canvas that embeds the edit, the outermost of
 * the deepest Claim's embedding, and waits for a moving camera to come to rest
 * first. It measures a frame after the Editor Drawer reports its frame, which
 * holds its final place while the drawer slides in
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
}: EditorDrawerRevealInputs & { readonly gate: Pick<PluginGate, 'getState' | 'subscribe'> }): void {
  const resource = useSyncExternalStore(gate.subscribe, () => outermostOfDeepest(gate.getState()));
  const revealed = useRef<EditorDrawerReveal | undefined>(undefined);
  useEffect(
    () =>
      scheduleEditorDrawerReveal(
        { canvas, editorDrawer, editId, moving, getViewport, setViewport },
        resource,
        revealed,
      ),
    [canvas, editorDrawer, editId, resource, moving, getViewport, setViewport],
  );
}
