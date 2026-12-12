import { useMemo, useSyncExternalStore } from 'react';
import type { SourceEditorDrawerStore } from '@project/ui';
import type { ResumeEditCommands } from '@project/resource-api/view/host';
import type { PluginGate } from './plugin-host/plugin-gate';
import { useExclusiveRunning } from './plugin-host/plugin-gate-context';
import { resumeEditCommands } from './resume-edit-commands';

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
