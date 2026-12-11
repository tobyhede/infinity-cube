import { useRef, useState, type ReactNode } from 'react';
import type { Story } from '@ladle/react';
import {
  createSourceEditorDrawerStore,
  PluginResource,
  SourceEditorDrawerProvider,
} from '@project/ui';
import { SourceEditDrawer } from '#components/SourceEditDrawer';
import type { ResourceFrameStyle } from '../support/CanvasResourceSpecimen';
import { useMarkdownStoryHost } from '../support/markdown-story-host';

/**
 * The Editor Drawer (ADR 0192, ADR 0193) as the application mounts it: the
 * production `SourceEditDrawer`, which composes `@project/ui`'s `EditorDrawer`
 * over the shadcn Drawer, rendered after the area it floats over. Its edits
 * come from a Markdown Resource drawn by its plugin through the Map surface's
 * host (ADR 0142); Edit on the Resource's rail opens one behind a tab.
 *
 * Against the shadcn Drawer it keeps the Base UI Drawer's portal, viewport
 * and slots, and deviates in two ways ADR 0192 asks for: it is
 * non-modal, so nothing behind it is inert and focus is not trapped, and its
 * own dismissals are off, so Escape, a press outside, a focus that leaves and
 * a swipe all keep it standing. It is drawn exactly as long as an edit runs.
 */
export default { title: 'Components/Editor Drawer' };

const FIELD_NOTES = `## Field notes

The canvas is a surface for arranging ideas. Serious editing belongs in an editor.`;

const frameOf = (width: number, height: number): ResourceFrameStyle => ({
  '--resource-width': `${String(width)}px`,
  '--resource-height': `${String(height)}px`,
  width: `${String(width)}px`,
  height: `${String(height)}px`,
});

/** The selected, Open Markdown Resource Field notes with its own host, its Edit on the rail. */
function EditedResource({ frame }: { readonly frame: ResourceFrameStyle }) {
  const title = 'Field notes';
  const { content, mapContent, operations } = useMarkdownStoryHost(FIELD_NOTES);
  const group = useRef<HTMLDivElement>(null);
  return (
    <div role="group" aria-label={`${title} on the canvas`} tabIndex={-1} ref={group} style={frame}>
      <PluginResource
        resourceId="story-field-notes"
        kind="markdown"
        title={{ title, readOnly: true, onReturnFocus: () => group.current?.focus() }}
        content={content}
        mapContent={mapContent}
        outline="rectangle"
        state="selected"
        graphColor="#1f77b4"
        readOnly={false}
        operations={operations}
      />
    </div>
  );
}

/** The drawer has no Command Dock beside it here, so nothing insets it. */
const NO_INSET = {};

/**
 * The area the drawer floats over, its Resource, and the drawer rendered
 * after it in the document, as the Space renders it after the canvas.
 */
function DrawerScene({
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
      <div
        ref={setArea}
        data-testid="drawer-area"
        className={`relative flex flex-wrap items-start gap-8 overflow-hidden p-8 ${className}`}
      >
        {children}
      </div>
      <SourceEditDrawer store={edits} container={area} inset={NO_INSET} />
    </SourceEditorDrawerProvider>
  );
}

/**
 * A Resource over a full-height area. Edit on its rail opens the drawer on the
 * right, beside the Resource it leaves usable; it moves to the left edge,
 * resizes by its inner edge, and remembers both.
 */
export const Desktop: Story = () => (
  <DrawerScene className="h-dvh w-full">
    <EditedResource frame={frameOf(420, 280)} />
  </DrawerScene>
);
Desktop.meta = { iframed: true };

/**
 * One Resource in an area narrower than `36rem`: the drawer takes the whole
 * width, with no edge to resize and no side to choose.
 */
export const Phone: Story = () => (
  <DrawerScene className="h-[844px] w-[390px] border border-border">
    <EditedResource frame={frameOf(300, 200)} />
  </DrawerScene>
);
Phone.meta = { iframed: true };
