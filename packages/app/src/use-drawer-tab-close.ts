import type { RefObject } from 'react';
import type { DrawerSourceEdit } from '@project/ui';
import { useKeyAnswers } from './key-dispatcher';
import { closeFocusedTab } from './source-edit-drawer';

/** Delete closes the focused edit tab while its Space is answering canvas keys. */
export function useDrawerTabClose(
  list: RefObject<HTMLElement | null>,
  edits: readonly DrawerSourceEdit[],
  close: (edit: DrawerSourceEdit) => void,
): void {
  useKeyAnswers(
    [
      {
        id: 'editorDrawer.closeEdit',
        answer: (event) => closeFocusedTab(event.target, list.current, edits, close),
      },
    ],
    'canvas',
  );
}
