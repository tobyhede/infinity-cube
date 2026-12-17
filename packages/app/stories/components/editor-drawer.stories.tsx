import type { Story } from '@ladle/react';
import type { ResourceFrameStyle } from '../support/CanvasResourceSpecimen';
import { EditorDrawerScene } from '../support/EditorDrawerScene';
import { EditedMarkdownResource } from '../support/EditedMarkdownResource';

/** The production Editor Pane alongside a Markdown Resource (ADR 0198). */
export default { title: 'Components/Editor Drawer' };

const FIELD_NOTES = `## Field notes

The canvas is a surface for arranging ideas. Serious editing belongs in an editor.`;

const frameOf = (width: number, height: number): ResourceFrameStyle => ({
  '--resource-width': `${String(width)}px`,
  '--resource-height': `${String(height)}px`,
  width: `${String(width)}px`,
  height: `${String(height)}px`,
});

/** Field notes, the Resource whose edit each story opens. */
const FieldNotes = ({ frame }: { readonly frame: ResourceFrameStyle }) => (
  <EditedMarkdownResource
    resourceId="story-field-notes"
    title="Field notes"
    text={FIELD_NOTES}
    graphColor="#1f77b4"
    frame={frame}
  />
);

/**
 * A Resource in a full-height container. Edit on its rail opens the Editor Drawer on the
 * right, beside the Resource it leaves usable; it moves to the left edge,
 * resizes by its inner edge, and remembers both.
 */
export const Desktop: Story = () => (
  <EditorDrawerScene className="flex h-dvh w-full flex-wrap items-start gap-8 overflow-hidden">
    <FieldNotes frame={frameOf(420, 280)} />
  </EditorDrawerScene>
);
Desktop.meta = { iframed: true };

/** The narrow layout reserves the full width for each surface. */
export const Phone: Story = () => (
  <EditorDrawerScene className="flex h-[844px] w-full max-w-[390px] flex-wrap items-start gap-8 overflow-hidden border border-border">
    <FieldNotes frame={frameOf(300, 200)} />
  </EditorDrawerScene>
);
Phone.meta = { iframed: true };
