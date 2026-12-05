import { Workflow } from 'lucide-react';
import {
  defineSourceEditedView,
  type SourceDrawAt,
  type SourceDrawing,
  type SourceDrawnProps,
} from '@project/resource-api/view';
import { MERMAID_MEDIA_TYPE, mermaidPlugin } from './domain';
import { renderWithMermaid, type RenderDiagram } from './mermaid';

/**
 * The Mermaid plugin's view (ADR 0142, ADR 0158): a source-edited view whose
 * Open content is the diagram Mermaid draws from the source asset, in the
 * rect's colour scheme. Reading, editing, saving, Open and Close, and keeping
 * a drawn diagram across an edit are `defineSourceEditedView`'s.
 */

/** The width Mermaid lays a diagram out at, unseen; the drawn diagram is scaled to the rect's width. */
const DIAGRAM_WIDTH = 640;

/** The inset the diagram and its notes are drawn at inside the rect. */
const INSET = 12;

/** What is drawn in place of the diagram where its source is empty. */
const EMPTY_DIAGRAM = 'This diagram is empty.';

/** What is drawn in place of the diagram where its source is empty and Edit is offered. */
const EMPTY_TO_EDIT = `${EMPTY_DIAGRAM} Edit it to write its Mermaid source.`;

/** What a note says where Mermaid failed without saying why. */
const UNDRAWN = 'Mermaid could not draw it.';

/** What is drawn: the SVG Mermaid drew, or `empty` for a blank source, which is not drawn. */
type Diagram = 'empty' | { readonly svg: string };

/** A blank source's answer, drawn at once, so `draw` is never asked to draw one. */
const blankDiagram = (source: string) => (source.trim() === '' ? 'empty' : undefined);

/** How many diagrams this page has drawn, so each is drawn under an id of its own. */
let drawings = 0;

/**
 * Draw `source` with `render` in the rect's scheme, laid out at its fixed
 * width in an element of its own inside `scratch`, removed once drawn. A
 * source Mermaid cannot draw rejects with Mermaid's own error.
 */
export const drawWith =
  (render: RenderDiagram) =>
  async (source: string, { scheme, scratch }: SourceDrawAt): Promise<{ readonly svg: string }> => {
    drawings += 1;
    const container = document.createElement('div');
    container.style.width = `${DIAGRAM_WIDTH}px`;
    scratch.append(container);
    try {
      return { svg: await render(`ic-mermaid-${drawings}`, source, scheme, container) };
    } finally {
      container.remove();
    }
  };

function diagramContent(drawing: SourceDrawing<Diagram>, mayEdit: boolean) {
  switch (drawing.state) {
    case 'drawing':
      return <div role="status" aria-label="Drawing diagram" style={{ minHeight: 24 }} />;
    case 'failed': {
      const reason =
        drawing.error instanceof Error && drawing.error.message.trim() !== ''
          ? drawing.error.message
          : UNDRAWN;
      // Keep Mermaid's source line and caret on separate lines.
      return (
        <p role="note" style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>
          {'This diagram cannot be drawn. '}
          <span style={{ display: 'block', fontFamily: 'ui-monospace, monospace' }}>{reason}</span>
        </p>
      );
    }
    case 'drawn':
      if (drawing.drawn === 'empty') {
        return (
          <p role="note" style={{ margin: 0, fontSize: 12 }}>
            {mayEdit ? EMPTY_TO_EDIT : EMPTY_DIAGRAM}
          </p>
        );
      }
      return (
        <div
          data-testid="mermaid-diagram"
          // Mermaid passes the SVG it answers through its DOMPurify sanitiser,
          // and at `strict` encodes a source's HTML tags and turns off its
          // clicks (ADR 0158). The diagram is drawn straight onto the rect. As a
          // flex item the SVG sits on no text baseline, and Mermaid's HTML
          // labels keep the line height they were measured at.
          style={{ display: 'flex' }}
          dangerouslySetInnerHTML={{ __html: drawing.drawn.svg }}
        />
      );
  }
}

/**
 * The transparent press over the diagram begins an edit by pointer. It stays
 * out of the tab order because the rail already offers the keyboard command.
 */
export function DrawnDiagram({ drawing, mayEdit, edit }: SourceDrawnProps<Diagram>) {
  return (
    <div style={{ position: 'relative', padding: INSET }}>
      {diagramContent(drawing, mayEdit)}
      {edit !== undefined && (
        <button
          type="button"
          aria-label={edit.label}
          tabIndex={-1}
          onClick={(event) => {
            event.stopPropagation();
            edit.begin();
          }}
          style={{
            position: 'absolute',
            inset: 0,
            border: 0,
            padding: 0,
            background: 'transparent',
            cursor: 'text',
          }}
        />
      )}
    </div>
  );
}

/** The Mermaid glyph. */
function MermaidGlyph({ size = 14 }: { readonly size?: number | undefined }) {
  return <Workflow size={size} />;
}

/**
 * The Mermaid plugin's view half, drawing its diagrams with `render`: Mermaid
 * itself in the build (`mermaidPluginView`), and a test's stand-in under
 * jsdom, which has no layout for Mermaid to draw with.
 */
export const mermaidPluginViewWith = (render: RenderDiagram) =>
  defineSourceEditedView(mermaidPlugin, {
    mediaType: MERMAID_MEDIA_TYPE,
    names: {
      source: 'Mermaid source',
      content: 'This source cannot be read.',
      uneditable: 'This source cannot be read, so it cannot be edited.',
      unsaved: 'The source could not be saved.',
    },
    Glyph: MermaidGlyph,
    opensOnSave: true,
    drawAtOnce: blankDiagram,
    draw: drawWith(render),
    Drawn: DrawnDiagram,
  });

export const mermaidPluginView = mermaidPluginViewWith(renderWithMermaid);

export type { DiagramTheme, RenderDiagram } from './mermaid';
