import type { RefObject } from 'react';
import type { PaneSourceEdit } from '@project/ui';
import { useKeyAnswers } from './key-dispatcher';
import { closeFocusedTab } from './source-edit-pane';

/** Delete closes the focused edit tab while its Space is answering canvas keys. */
export function usePaneTabClose(
  list: RefObject<HTMLElement | null>,
  edits: readonly PaneSourceEdit[],
  close: (edit: PaneSourceEdit) => void,
): void {
  useKeyAnswers(
    [
      {
        id: 'editorPane.closeEdit',
        answer: (event) => closeFocusedTab(event.target, list.current, edits, close),
      },
    ],
    'canvas',
  );
}
