import type { RefObject } from 'react';
import type { EditorPaneSourceEdit } from '@project/ui';
import { useKeyAnswers } from './key-dispatcher';
import { closeFocusedTab } from './source-editor-pane';

/** Delete closes the focused edit tab while its Space is answering canvas keys. */
export function useEditorPaneTabClose(
  list: RefObject<HTMLElement | null>,
  edits: readonly EditorPaneSourceEdit[],
  close: (edit: EditorPaneSourceEdit) => void,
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
