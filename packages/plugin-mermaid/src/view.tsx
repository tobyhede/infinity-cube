import { Workflow } from 'lucide-react';
import {
  defineSourceEditedView,
  type SourceDrawAt,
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

/** What `draw` answers: the SVG Mermaid drew, or `empty` for a blank source, which is not drawn. */
export type Diagram = 'empty' | { readonly svg: string };

/** How many diagrams this page has drawn, so each is drawn under an id of its own. */
let drawings = 0;

/**
 * Draw `source` with `render` in the rect's scheme, laid out at its fixed
 * width in an element of its own inside `scratch`, removed once drawn. A
 * blank source is no diagram rather than a failed one, and asks Mermaid for
 * nothing; a source Mermaid cannot draw rejects with Mermaid's own error.
 */
export const drawWith =
  (render: RenderDiagram) =>
  async (source: string, { scheme, scratch }: SourceDrawAt): Promise<Diagram> => {
    if (source.trim() === '') return 'empty';
    drawings += 1;
    const container = document.createElement('div');
    container.style.width = `${DIAGRAM_WIDTH}px`;
    scratch.append(container);
    try {
      return { svg: await render(`mermaid-${drawings}`, source, scheme, container) };
    } finally {
      container.remove();
    }
  };

/**
 * A diagram as Mermaid drew it, or a note saying why there is none, with the
 * press that begins an edit where one is offered: a transparent button over
 * the whole diagram, out of the tab order since the rail's Edit is the
 * keyboard's way in. An empty diagram's note names Edit only where Edit is
 * offered (`mayEdit`).
 */
export function DrawnDiagram({ drawing, mayEdit, edit }: SourceDrawnProps<Diagram>) {
  // Why a diagram cannot be drawn: Mermaid's own message where it gave one,
  // which names the line its parser stopped at.
  const failed =
    drawing.state === 'failed' &&
    drawing.error instanceof Error &&
    drawing.error.message.trim() !== ''
      ? drawing.error.message
      : UNDRAWN;
  return (
    <div style={{ position: 'relative', padding: INSET }}>
      {drawing.state === 'drawn' && drawing.drawn !== 'empty' ? (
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
      ) : drawing.state === 'failed' ? (
        // Mermaid's message runs over lines, a source line under a caret among
        // them, which are kept as it wrote them.
        <p role="note" style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>
          {'This diagram cannot be drawn. '}
          <span style={{ display: 'block', fontFamily: 'ui-monospace, monospace' }}>{failed}</span>
        </p>
      ) : drawing.state === 'drawn' ? (
        <p role="note" style={{ margin: 0, fontSize: 12 }}>
          {mayEdit ? EMPTY_TO_EDIT : EMPTY_DIAGRAM}
        </p>
      ) : (
        <div role="status" aria-label="Drawing diagram" style={{ minHeight: 24 }} />
      )}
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
      unsaved: 'The source could not be saved.',
    },
    Glyph: MermaidGlyph,
    draw: drawWith(render),
    Drawn: DrawnDiagram,
  });

export const mermaidPluginView = mermaidPluginViewWith(renderWithMermaid);

export type { DiagramTheme, RenderDiagram } from './mermaid';
