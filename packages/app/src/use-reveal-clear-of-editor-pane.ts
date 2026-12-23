import { useEffect, useRef, useSyncExternalStore } from 'react';
import { nodeIdOfEmbedding } from './embedded-map';
import type { PluginGate } from './plugin-host/plugin-gate';
import {
  scheduleEditorPaneReveal,
  type EditorPaneReveal,
  type EditorPaneRevealInputs,
} from './reveal-clear-of-editor-pane';

/**
 * When a source edit begins, pans the canvas just clear of the Editor Pane
 * (RD-87), once for each edit and the drawing that holds its Claim, as
 * `scheduleEditorPaneReveal` measures and decides.
 *
 * It pans the edited drawing on this canvas, including an embedded placement,
 * once the camera rests and both the drawing and its toolbar are present.
 */
export function useRevealClearOfEditorPane({
  canvas,
  editorPane,
  editId,
  gate,
  moving,
  getViewport,
  setViewport,
}: EditorPaneRevealInputs & { readonly gate: Pick<PluginGate, 'getState' | 'subscribe'> }): void {
  const resource = useSyncExternalStore(gate.subscribe, () =>
    nodeIdOfEmbedding(gate.getState().holders.at(-1)),
  );
  const revealed = useRef<EditorPaneReveal | undefined>(undefined);
  useEffect(
    () =>
      scheduleEditorPaneReveal(
        { canvas, editorPane, editId, moving, getViewport, setViewport },
        resource,
        revealed,
      ),
    [canvas, editorPane, editId, resource, moving, getViewport, setViewport],
  );
}
