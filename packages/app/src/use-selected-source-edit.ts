import { useState } from 'react';
import type { EditorPaneSourceEdit } from '@project/ui';
import { drawnSelection, selectedEdit, type DrawnSelection } from './source-editor-pane';

/** The selected edit, used by both the Editor Pane and the canvas that pans it into view. */
export function useSelectedSourceEdit(
  edits: readonly EditorPaneSourceEdit[],
): EditorPaneSourceEdit | undefined {
  // What the Editor Pane drew selected last, so a render in which the surfaces
  // disagree draws the edit the gate chose.
  const [drawn, setDrawn] = useState<DrawnSelection>({ edits: [], id: null });
  const selected = selectedEdit(edits, drawn);
  const nowDrawn = drawnSelection(drawn, edits, selected);
  if (nowDrawn !== drawn) setDrawn(nowDrawn);
  return selected;
}
