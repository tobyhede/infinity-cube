import { useState, useSyncExternalStore } from 'react';
import { useOpenSpaces } from '../open-spaces-context';
import { createPluginGate, type PluginGate } from './plugin-gate';

/**
 * The page's one Claim chain and exclusive gate (ADR 0142), which Open Spaces
 * holds for every Space it composes, or one of this caller's own where no
 * Open Spaces is mounted, as in a story or a test that draws a canvas alone.
 */
export function usePluginGate(): PluginGate {
  const [own] = useState(createPluginGate);
  return useOpenSpaces()?.pluginGate ?? own;
}

/**
 * Whether a source edit's Claim is held behind this gate: the hold ADR 0192
 * sets on leaving the Map and on Full View while it is
 * (`packages/app/test/SpaceApp.test.tsx`, "holds leaving the Map and
 * withdraws Full View until the edit ends, and keeps Graphs live").
 */
export function useEditingSource(gate: PluginGate): boolean {
  return useSyncExternalStore(gate.subscribe, gate.editingSource, gate.editingSource);
}

/**
 * Whether exclusive work runs behind this gate: the hold ADR 0126 sets on
 * authoring and navigation while it does.
 */
export function useExclusiveRunning(gate: PluginGate): boolean {
  return useSyncExternalStore(gate.subscribe, gate.exclusiveRunning, gate.exclusiveRunning);
}
