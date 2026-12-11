import { useState, type ReactNode } from 'react';
import { createSourceEditorDrawerStore, SourceEditorDrawerProvider } from '@project/ui';
import { SourceEditDrawer } from '#components/SourceEditDrawer';

/** The Editor Drawer has no Command Dock beside it in a story, so nothing insets it. */
const NO_INSET = {};

/**
 * The container a story's Editor Drawer floats over, the Resources the story
 * draws in it, and the application's Editor Drawer rendered after it in the
 * document, as
 * the Space renders it after the canvas (ADR 0192, ADR 0193). `className`
 * lays the container out; it is positioned here, since the Editor Drawer needs
 * that.
 */
export function EditorDrawerScene({
  className,
  children,
}: {
  readonly className: string;
  readonly children: ReactNode;
}) {
  const [edits] = useState(createSourceEditorDrawerStore);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  return (
    <SourceEditorDrawerProvider store={edits}>
      <div
        ref={setContainer}
        data-testid="editor-drawer-container"
        className={`relative ${className}`}
      >
        {children}
      </div>
      <SourceEditDrawer store={edits} container={container} inset={NO_INSET} />
    </SourceEditorDrawerProvider>
  );
}
