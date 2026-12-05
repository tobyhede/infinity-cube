import { Workflow } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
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

/** The width Mermaid lays a diagram out at, unseen; the drawn diagram is scaled to fit the rect. */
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

function diagramContent(drawing: SourceDrawing<Diagram>, mayEdit: boolean, bounded: boolean) {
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
      return <FittedDiagram svg={drawing.drawn.svg} bounded={bounded} />;
  }
}

/**
 * Make the SVG Mermaid drew scale to the box it is in, keeping its
 * proportions (ADR 0191): in a `bounded` box, on both axes, so it meets the
 * box on its limiting axis; otherwise to the box's width, at the height that
 * width gives it. Mermaid caps a diagram at the width it was laid out at,
 * which is lifted; a diagram that declares its size but no view box is given
 * one of that size. Mermaid's other styling of the SVG is kept.
 */
function fitSvg(svg: SVGSVGElement, bounded: boolean): void {
  if (!svg.hasAttribute('viewBox')) {
    const width = Number.parseFloat(svg.getAttribute('width') ?? '');
    const height = Number.parseFloat(svg.getAttribute('height') ?? '');
    if (width > 0 && height > 0) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.style.display = 'block';
  svg.style.width = '100%';
  svg.style.height = bounded ? '100%' : 'auto';
  svg.style.maxWidth = 'none';
}

/** The SVG Mermaid drew, scaled to fit the box it is drawn in. */
function FittedDiagram({ svg, bounded }: { readonly svg: string; readonly bounded: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const drawn = box.current?.querySelector('svg');
    if (drawn instanceof SVGSVGElement) fitSvg(drawn, bounded);
  }, [svg, bounded]);
  return (
    <div
      ref={box}
      data-testid="mermaid-diagram"
      // Mermaid passes the SVG it answers through its DOMPurify sanitiser,
      // and at `strict` encodes a source's HTML tags and turns off its
      // clicks (ADR 0158). The diagram is drawn straight onto the rect.
      // Mermaid's HTML labels keep the line height they were measured at.
      style={bounded ? { width: '100%', height: '100%' } : { width: '100%' }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** Whether the diagram itself is drawn, rather than a note in its place. */
const isDiagram = (drawing: SourceDrawing<Diagram>): boolean =>
  drawing.state === 'drawn' && drawing.drawn !== 'empty';

/**
 * Whether the room the element `own` holds is drawn in has a height of its
 * own for a diagram to fill, as a Resource's rect gives it, rather than one
 * its content gives it, as a list of presented notes does. A diagram filling
 * its room adds no height to it, so a room of no height is one whose content
 * sizes it: the diagram is then drawn in flow, and fills the room again only
 * once the room is taller than that drawing. Where the page cannot observe a
 * size, the room is taken to have one.
 */
function useBoundedRoom(own: RefObject<HTMLElement | null>): boolean {
  const [bounded, setBounded] = useState(true);
  useLayoutEffect(() => {
    const drawnIn = own.current;
    const room = drawnIn?.parentElement;
    if (drawnIn === null || room === null || room === undefined) return undefined;
    if (!('ResizeObserver' in window)) return undefined;
    const read = (): void => {
      setBounded((was) =>
        was ? room.clientHeight > 0 : room.clientHeight > drawnIn.offsetHeight + 1,
      );
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(room);
    return () => observer.disconnect();
  }, [own]);
  return bounded;
}

/**
 * The transparent press over the diagram begins an edit by pointer. It stays
 * out of the tab order because the rail already offers the keyboard command.
 */
export function DrawnDiagram({ drawing, mayEdit, edit }: SourceDrawnProps<Diagram>) {
  const own = useRef<HTMLDivElement>(null);
  const bounded = useBoundedRoom(own);
  return (
    <div
      ref={own}
      // A drawn diagram fills the positioned room below the Title, whatever
      // its own size (ADR 0191); a note, or a diagram in a room with no height
      // of its own, sits in flow at the top of it.
      style={
        isDiagram(drawing) && bounded
          ? { position: 'absolute', inset: 0, padding: INSET, boxSizing: 'border-box' }
          : { position: 'relative', padding: INSET }
      }
    >
      {diagramContent(drawing, mayEdit, bounded)}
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
    drawAtOnce: blankDiagram,
    draw: drawWith(render),
    Drawn: DrawnDiagram,
  });

export const mermaidPluginView = mermaidPluginViewWith(renderWithMermaid);

export type { DiagramTheme, RenderDiagram } from './mermaid';
