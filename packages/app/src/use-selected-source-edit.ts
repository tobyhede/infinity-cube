import { useState } from 'react';
import type { DrawerSourceEdit } from '@project/ui';
import { drawnSelection, selectedEdit, type DrawnSelection } from './source-edit-drawer';

/** The selected edit, used by both the drawer and the canvas that pans it into view. */
export function useSelectedSourceEdit(
  edits: readonly DrawerSourceEdit[],
): DrawerSourceEdit | undefined {
  // What the drawer drew selected last, so a render in which the surfaces
  // disagree draws the edit the gate chose.
  const [drawn, setDrawn] = useState<DrawnSelection>({ edits: [], id: null });
  const selected = selectedEdit(edits, drawn);
  const nowDrawn = drawnSelection(drawn, edits, selected);
  if (nowDrawn !== drawn) setDrawn(nowDrawn);
  return selected;
}
