import type { KeyboardEvent } from 'react';

/**
 * What a press in the source editor a host draws does, with no React (ADR
 * 0184): the two keys the editor withholds from CodeMirror (ADR 0063,
 * `PANE_OWNED_KEYS`). `Mod-Enter` runs `onSave`. `Escape` runs `onCancel`
 * where the host draws the editor in place, and nothing in the Editor Drawer
 * (ADR 0193). Either goes no further, so no element around the editor sees it.
 */
export function answerSourceEditorKey(
  event: KeyboardEvent<HTMLElement>,
  {
    escapeCancels,
    onSave,
    onCancel,
  }: {
    readonly escapeCancels: boolean;
    readonly onSave?: (() => void) | undefined;
    readonly onCancel?: (() => void) | undefined;
  },
): void {
  const commits = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
  if (event.key !== 'Escape' && !commits) return;
  event.preventDefault();
  event.stopPropagation();
  if (commits) onSave?.();
  else if (escapeCancels) onCancel?.();
}
