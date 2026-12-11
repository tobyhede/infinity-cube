import type { KeyboardEvent } from 'react';

/**
 * What a press in the Editor Drawer's source editor does, with no React value
 * (ADR 0184): the two keys the editor withholds from CodeMirror (ADR 0063,
 * `PANE_OWNED_KEYS`). `Mod-Enter` runs `onSave`, and `Escape` discards nothing
 * (ADR 0193). Neither goes further, so no element around the editor sees it.
 */
export function answerSourceEditorKey(
  event: KeyboardEvent<HTMLElement>,
  onSave: (() => void) | undefined,
): void {
  const commits = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
  if (event.key !== 'Escape' && !commits) return;
  event.preventDefault();
  event.stopPropagation();
  if (commits) onSave?.();
}
