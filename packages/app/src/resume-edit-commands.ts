import type { SourceEditorDrawerStore } from '@project/ui';
import type { ResumeEditCommands, ResumeSourceEdit } from '@project/resource-api/view/host';
import type { PluginGate } from './plugin-host/plugin-gate';
import { selectedEditorIn } from './source-edit-drawer';

/** Edit from another drawing uses the tab that owns the Resource's draft (ED-84). */
export function resumeEditCommands({
  targets,
  exclusive,
  store,
  gate,
  popup,
}: {
  readonly targets: ReturnType<SourceEditorDrawerStore['editTargets']>;
  readonly exclusive: boolean;
  readonly store: SourceEditorDrawerStore;
  readonly gate: PluginGate;
  readonly popup: HTMLElement | null;
}): ResumeEditCommands {
  const commands = new Map<string, ResumeSourceEdit>();
  if (exclusive) return commands;
  for (const { resourceId, id } of targets) {
    if (resourceId === undefined) continue;
    commands.set(resourceId, () => {
      if (gate.exclusiveRunning()) return 'busy';
      const current = store
        .edits()
        .find((edit) => edit.id === id && edit.resourceId === resourceId);
      if (current === undefined) return;
      const tab = popup?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (tab?.getAttribute('data-edit-id') === id) selectedEditorIn(popup)?.focus();
      else current.select();
      return undefined;
    });
  }
  return commands;
}
