import { useMemo, useState, useSyncExternalStore } from 'react';
import type { DrawerSourceEdit, SourceEditorDrawerStore } from '@project/ui';
import type { ResumeEditCommands } from '@project/resource-api/view/host';
import type { PluginGate } from './plugin-host/plugin-gate';
import { useExclusiveRunning } from './plugin-host/plugin-gate-context';
import {
  drawnSelection,
  resumeEditCommands,
  selectedEdit,
  type DrawnSelection,
} from './source-edit-drawer';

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

/** A drawing's Edit command changes when its target opens or closes, independently of typing. */
export function useResumeEditCommands(
  store: SourceEditorDrawerStore,
  gate: PluginGate,
  popup: HTMLElement | null,
): ResumeEditCommands {
  const exclusive = useExclusiveRunning(gate);
  const targets = useSyncExternalStore(store.subscribe, store.editTargets);
  return useMemo(
    () => resumeEditCommands({ targets, exclusive, store, gate, popup }),
    [targets, store, gate, popup, exclusive],
  );
}
