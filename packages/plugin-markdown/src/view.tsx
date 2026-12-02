import { StickyNote } from 'lucide-react';
import {
  defineSourceEditedView,
  RenderedMarkdown,
  type SourceDrawnProps,
} from '@project/resource-api/view';
import { MARKDOWN_MEDIA_TYPE, markdownPlugin } from './domain';

/**
 * The Markdown plugin's view (ADR 0020, ADR 0064, ADR 0142): a source-edited
 * view whose Open content is its text, drawn as the host renders Markdown.
 * Drawing it takes no work, so it has no `draw`.
 */

/** The Markdown glyph. */
function MarkdownGlyph({ size = 14 }: { readonly size?: number | undefined }) {
  return <StickyNote size={size} />;
}

/**
 * A Markdown Resource's Open content: its text, rendered, with a first heading
 * that repeats its Title left out, and the edit target on it where offered.
 */
function DrawnMarkdown({ drawing, name, edit }: SourceDrawnProps<string>) {
  // Without `draw` the text is drawn at once, so it is never still drawing or failed.
  if (drawing.state !== 'drawn') return null;
  return <RenderedMarkdown markdown={drawing.drawn} drawnName={name} edit={edit} />;
}

export const markdownPluginView = defineSourceEditedView(markdownPlugin, {
  minimumSuggestedEditSize: { width: 480, height: 300 },
  mediaType: MARKDOWN_MEDIA_TYPE,
  names: {
    source: 'Markdown source',
    content: 'This text cannot be read.',
    uneditable: 'This text cannot be read, so it cannot be edited.',
    unsaved: 'The text could not be saved.',
  },
  Glyph: MarkdownGlyph,
  Drawn: DrawnMarkdown,
});
