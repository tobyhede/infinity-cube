import type { SourceEditorPaneStore } from '@project/ui';
import type { ResumeEditCommands, ResumeSourceEdit } from '@project/resource-api/view/host';
import type { PluginGate } from './plugin-host/plugin-gate';
import { selectedEditorIn } from './source-editor-pane';

/** Edit from another drawing uses the tab that owns the Resource's draft (ED-84). */
export function resumeEditCommands({
  targets,
  exclusive,
  store,
  gate,
  popup,
}: {
  readonly targets: ReturnType<SourceEditorPaneStore['editTargets']>;
  readonly exclusive: boolean;
  readonly store: SourceEditorPaneStore;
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
      // Without scrolling: the editor keeps its own caret and scroll position
      // while the focus is elsewhere, and WebKit scrolls a focused editor back
      // to its start.
      if (tab?.getAttribute('data-edit-id') === id) {
        selectedEditorIn(popup)?.focus({ preventScroll: true });
      } else current.select();
      return undefined;
    });
  }
  return commands;
}
