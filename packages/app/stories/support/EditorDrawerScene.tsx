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
      <div ref={setContainer} data-testid="editor-drawer-container" className={className}>
        <SourceEditDrawer store={edits} container={container} onFrame={setFrame}>
          <div className="flex size-full flex-wrap items-start gap-3 overflow-auto p-8">
            {children}
          </div>
        </SourceEditDrawer>
      </div>
    </SourceEditorDrawerProvider>
  );
}
