import { useEffect, useRef, useSyncExternalStore } from 'react';
import { nodeIdOfEmbedding } from './embedded-map';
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
 * It pans the edited drawing on this canvas, including an embedded placement,
 * once the camera rests and both the drawing and its toolbar are present.
 * It measures the docked frame as the Editor Drawer slides in
 * (`reveal-clear-of-editor-drawer.test.tsx`; `editing.spec.ts` › "Editing
 * pans the Resource just clear of the Editor Drawer on the left").
 */
export function useRevealClearOfEditorDrawer({
  canvas,
  editorDrawer,
  editId,
  nodeId,
  gate,
  moving,
  getViewport,
  setViewport,
}: EditorDrawerRevealInputs & {
  readonly nodeId?: string | undefined;
  readonly gate: Pick<PluginGate, 'getState' | 'subscribe'>;
}): void {
  const resource = useSyncExternalStore(
    gate.subscribe,
    () => nodeId ?? nodeIdOfEmbedding(gate.getState().holders.at(-1)),
  );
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
