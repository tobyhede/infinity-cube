import { useState, type ReactNode } from 'react';
import {
  createSourceEditorPaneStore,
  SourceEditorPaneProvider,
  type EditorPaneFrame,
} from '@project/ui';
import { SourceEditorPane } from '#components/SourceEditorPane';
import type { PluginGate } from '#src/plugin-host/plugin-gate';
import { usePluginGate } from '#src/plugin-host/plugin-gate-context';
import { useResumeEditCommands } from '#src/use-resume-edit-commands';

export function EditorPaneScene({
  className,
  gate,
  children,
}: {
  readonly className: string;
  readonly gate?: PluginGate | undefined;
  readonly children: ReactNode;
}) {
  const [edits] = useState(createSourceEditorPaneStore);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [frame, setFrame] = useState<EditorPaneFrame | null>(null);
  const own = usePluginGate();
  const resume = useResumeEditCommands(edits, gate ?? own, frame?.element ?? null);
  return (
    <SourceEditorPaneProvider store={edits} resume={resume}>
      <div ref={setContainer} data-testid="editor-pane-container" className={className}>
        <SourceEditorPane store={edits} container={container} onFrame={setFrame}>
          <div className="flex size-full flex-wrap items-start gap-3 overflow-auto p-8">
            {children}
          </div>
        </SourceEditorPane>
      </div>
    </SourceEditorPaneProvider>
  );
}
