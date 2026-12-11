import { useState, type ReactNode } from 'react';
import { createSourceEditorDrawerStore, SourceEditorDrawerProvider } from '@project/ui';
import { SourceEditDrawer } from '#components/SourceEditDrawer';

/** The drawer has no Command Dock beside it in a story, so nothing insets it. */
const NO_INSET = {};

/**
 * The area a story's Editor Drawer floats over, the Resources the story draws
 * in it, and the application's drawer rendered after it in the document, as
 * the Space renders it after the canvas (ADR 0192, ADR 0193). `className`
 * lays the area out; it is positioned here, since the drawer needs that.
 */
export function DrawerScene({
  className,
  children,
}: {
  readonly className: string;
  readonly children: ReactNode;
}) {
  const [edits] = useState(createSourceEditorDrawerStore);
  const [area, setArea] = useState<HTMLDivElement | null>(null);
  return (
    <SourceEditorDrawerProvider store={edits}>
      <div ref={setArea} data-testid="drawer-area" className={`relative ${className}`}>
        {children}
      </div>
      <SourceEditDrawer store={edits} container={area} inset={NO_INSET} />
    </SourceEditorDrawerProvider>
  );
}
