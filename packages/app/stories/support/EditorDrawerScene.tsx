import { useState, type ReactNode } from 'react';
import {
  createSourceEditorDrawerStore,
  SourceEditorDrawerProvider,
  type EditorDrawerFrame,
} from '@project/ui';
import { SourceEditDrawer } from '#components/SourceEditDrawer';
import type { PluginGate } from '#src/plugin-host/plugin-gate';
import { usePluginGate } from '#src/plugin-host/plugin-gate-context';
import { useResumeEditCommands } from '#src/use-resume-edit-commands';

/** The Editor Drawer has no Command Dock beside it in a story, so nothing insets it. */
const NO_INSET = {};

/**
 * The container a story's Editor Drawer floats over, the Resources the story
 * draws in it, and the application's Editor Drawer rendered after it in the
 * document, as
 * the Space renders it after the canvas (ADR 0192, ADR 0193). `className`
 * lays the container out; it is positioned here, since the Editor Drawer needs
 * that. Edit on a Resource whose edit is open returns to its tab, as in the
 * application (ED-84); a story whose Resources claim through a gate passes it.
 */
export function EditorDrawerScene({
  className,
  gate,
  children,
}: {
  readonly className: string;
  readonly gate?: PluginGate | undefined;
  readonly children: ReactNode;
}) {
  const [edits] = useState(createSourceEditorDrawerStore);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [frame, setFrame] = useState<EditorDrawerFrame | null>(null);
  const own = usePluginGate();
  const resume = useResumeEditCommands(edits, gate ?? own, frame?.element ?? null);
  return (
    <SourceEditorDrawerProvider store={edits} resume={resume}>
      <div
        ref={setContainer}
        data-testid="editor-drawer-container"
        className={`relative ${className}`}
      >
        {children}
      </div>
      <SourceEditDrawer store={edits} container={container} inset={NO_INSET} onFrame={setFrame} />
    </SourceEditorDrawerProvider>
  );
}
