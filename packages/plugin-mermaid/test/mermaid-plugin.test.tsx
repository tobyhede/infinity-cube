import type { ComponentProps } from 'react';
import { z } from 'zod';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EMPTY_ASSET, lineFeedText, type AssetRef } from '@project/resource-api/domain';
import { renderPlugin } from '@project/resource-api/view/testing';
import {
  mermaidPlugin,
  type MermaidContent,
  type MermaidMapContent,
} from '@project/plugin-mermaid/domain';
import {
  drawWith,
  DrawnDiagram,
  mermaidPluginView as builtView,
  mermaidPluginViewWith,
  type DiagramTheme,
  type RenderDiagram,
} from '@project/plugin-mermaid/view';
import { MERMAID_SETTINGS, loadOnce, settingsIn } from '../src/mermaid';

/*
 * Reading, editing, saving, Open and Close, the colour scheme and keeping a
 * drawn diagram are `defineSourceEditedView`'s, and its suite covers them.
 * This suite covers what the Mermaid plugin hands it: `draw` and `Drawn`.
 */

const TEXT_REF: AssetRef = '/assets/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const SAVED_REF: AssetRef = '/assets/BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA';
const content: MermaidContent = { url: TEXT_REF };
const open: MermaidMapContent = { open: true };
const closed: MermaidMapContent = { open: false };

/**
 * What draws a diagram under jsdom, which has no layout for Mermaid: its source
 * as the text of an SVG declaring its size as Mermaid's does, and a source that
 * begins `bad` refused as Mermaid refuses one it cannot parse.
 */
const drawn: string[] = [];
const drawText: RenderDiagram = (id, source) => {
  drawn.push(source);
  if (source.startsWith('bad')) {
    return Promise.reject(new Error('Parse error on line 1: expecting a diagram type.'));
  }
  const text = source.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return Promise.resolve(`<svg id="${id}" role="img"><text>${text}</text></svg>`);
};
const mermaidPluginView = mermaidPluginViewWith(drawText);

beforeEach(() => {
  drawn.length = 0;
});

const reading = (texts: Record<string, string>) => ({
  read: (ref: AssetRef) =>
    Promise.resolve(
      texts[ref] === undefined
        ? { refused: 'That text is not stored here.' }
        : new Blob([texts[ref]], { type: 'text/vnd.mermaid' }),
    ),
});

/** A Blob's bytes as text. */
const textOf = (bytes: Blob): Promise<string> =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(z.string().parse(reader.result));
    reader.readAsText(bytes);
  });

/** An Edit size the Map stores, so an edit begins at once, measuring nothing (ADR 0178). */
const STORED_EDIT_SIZE = { width: 640, height: 360 };
const editable = { content: true, map: true, claim: true, store: true } as const;

describe('the Mermaid plugin’s domain half', () => {
  it('is the `mermaid` kind, created empty from the Command Dock, drawn by Mermaid in the build', () => {
    expect(mermaidPlugin.kind).toBe('mermaid');
    expect(builtView.kind).toBe('mermaid');
    expect(builtView.creates?.map(({ from }) => from)).toEqual(['dock']);
  });

  it('is Closed where a Map stores nothing, Open where there is no Map, Open where it is created, and starts as the empty asset', () => {
    expect(mermaidPlugin.mapContent.default).toEqual(closed);
    expect(mermaidPlugin.mapContent.withoutMap).toEqual(open);
    expect(mermaidPlugin.mapContent.created).toEqual(open);
    expect(mermaidPlugin.newContent).toEqual({ url: EMPTY_ASSET });
    expect(mermaidPlugin.mayBeTarget).toBe(true);
  });

  it('keeps its text by URL alone, refusing a source, a path or a media type', () => {
    expect(mermaidPlugin.content.parse(content)).toEqual(content);
    expect(mermaidPlugin.content.safeParse({ source: '# x' }).success).toBe(false);
    expect(
      mermaidPlugin.content.safeParse({ path: 'a.md', mediaType: 'text/vnd.mermaid' }).success,
    ).toBe(false);
    expect(mermaidPlugin.content.safeParse({ url: TEXT_REF, source: '' }).success).toBe(false);
    expect(mermaidPlugin.content.safeParse({ url: 'https://example.com/a.md' }).success).toBe(
      false,
    );
    expect(mermaidPlugin.mapContent.schema.safeParse({ shape: 'pill' }).success).toBe(false);
  });

  it('stores text with `\\n` line endings', () => {
    expect(lineFeedText('a\r\nb\rc\n')).toBe('a\nb\nc\n');
  });
});

describe('the Mermaid plugin’s view', () => {
  it('shows the empty note without first showing a drawing status', async () => {
    const rendered = renderPlugin(mermaidPluginView.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: '  ' }),
    });
    const statuses: Element[] = [];
    const status = '[role="status"][aria-label="Drawing diagram"]';
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(status)) statuses.push(node);
          statuses.push(...node.querySelectorAll(status));
        }
      }
    });
    observer.observe(rendered.container, { childList: true, subtree: true });
    try {
      expect(await screen.findByText('This diagram is empty.')).toBeInTheDocument();
      expect(statuses).toEqual([]);
      expect(drawn).toEqual([]);
    } finally {
      observer.disconnect();
    }
  });

  it('edits from Closed, Saves, and is left Open drawing the saved diagram', async () => {
    const stored: string[] = [];
    const rendered = renderPlugin(mermaidPluginView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: {
        ...reading({ [TEXT_REF]: 'graph TD' }),
        store: async (bytes) => {
          stored.push(await textOf(bytes));
          expect(bytes.type).toBe('text/vnd.mermaid');
          return SAVED_REF;
        },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    const source = await screen.findByRole('textbox', { name: 'Mermaid source of Notes' });
    expect(source).toHaveValue('graph TD');
    fireEvent.change(source, { target: { value: 'graph LR' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(stored).toEqual(['graph LR']);
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
    expect(rendered.commits.map).toEqual([open]);
    expect(document.querySelector('[data-open]')).toHaveAttribute('data-open', 'true');
    expect(await screen.findByTestId('mermaid-diagram')).toHaveTextContent('graph LR');
    expect(screen.queryByRole('img', { name: 'Mermaid Resource' })).toBeNull();
    expect(rendered.commits.claims.released).toBe(1);
  });

  it('is left Open by a Save that changed nothing, begun from Closed (ADR 0191)', async () => {
    const rendered = renderPlugin(mermaidPluginView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'graph TD' }), store: () => Promise.resolve(SAVED_REF) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    await screen.findByRole('textbox', { name: 'Mermaid source of Notes' });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(rendered.commits.content).toEqual([]);
    expect(rendered.commits.map).toEqual([open]);
    expect(await screen.findByTestId('mermaid-diagram')).toHaveTextContent('graph TD');
  });

  it('commits no Open when Saved while already Open', async () => {
    const rendered = renderPlugin(mermaidPluginView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'graph TD' }), store: () => Promise.resolve(SAVED_REF) },
    });
    await screen.findByTestId('mermaid-diagram');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'graph LR' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
    expect(rendered.commits.map).toEqual([]);
  });

  it('is left Closed by Cancel, begun from Closed, and Escape discards nothing (ADR 0178, ADR 0193)', async () => {
    const rendered = renderPlugin(mermaidPluginView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'graph TD' }), store: () => Promise.resolve(SAVED_REF) },
    });
    const edit = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
      fireEvent.change(await screen.findByRole('textbox', { name: 'Mermaid source of Notes' }), {
        target: { value: 'graph LR' },
      });
    };
    await edit();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.querySelector('[data-open]')).toHaveAttribute('data-open', 'false');
    await edit();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(screen.getByRole('textbox')).toHaveValue('graph LR');
    expect(document.querySelector('[data-open]')).toHaveAttribute('data-open', 'false');
    expect(screen.getByRole('img', { name: 'Mermaid Resource' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(rendered.commits.content).toEqual([]);
    expect(rendered.commits.map).toEqual([]);
    expect(drawn).toEqual([]);
  });

  it('shows its diagram at once, drawing nothing again, when an unchanged edit is cancelled', async () => {
    renderPlugin(mermaidPluginView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'graph TD' }),
    });
    await screen.findByTestId('mermaid-diagram');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(screen.queryByRole('status', { name: 'Drawing diagram' })).toBeNull();
    expect(screen.getByTestId('mermaid-diagram')).toHaveTextContent('graph TD');
    expect(drawn).toEqual(['graph TD']);
  });

  it('draws its diagram when Open with no commit, offering no Edit, as on the Stage', async () => {
    renderPlugin(mermaidPluginView.View, {
      content,
      map: open,
      title: 'Notes',
      selected: true,
      assets: reading({ [TEXT_REF]: 'graph TD\n  A --> B' }),
    });
    const diagram = await screen.findByTestId('mermaid-diagram');
    expect(diagram.querySelector('svg')).toHaveTextContent('graph TD A --> B');
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('names no Edit in the empty note when Open with no commit, as on the Stage', async () => {
    renderPlugin(mermaidPluginView.View, {
      content: { url: EMPTY_ASSET },
      map: open,
      title: 'Notes',
      assets: reading({ [EMPTY_ASSET]: '' }),
    });
    expect(await screen.findByRole('note')).toHaveTextContent(/^This diagram is empty\.$/u);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the theme a diagram is drawn in', () => {
  it('sets Mermaid’s theme for the canvas’s colour scheme beside its other settings', () => {
    expect(settingsIn('light')).toEqual({ ...MERMAID_SETTINGS, theme: 'neutral' });
    expect(settingsIn('dark')).toEqual({ ...MERMAID_SETTINGS, theme: 'dark' });
  });
});

describe('Mermaid, fetched on first draw', () => {
  it('is set up at its `strict` security level, with its error drawing suppressed', () => {
    expect(MERMAID_SETTINGS).toEqual({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
    });
  });

  it('is fetched once while that fetch holds, and again after one fails', async () => {
    let calls = 0;
    const load = loadOnce(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(calls);
    });
    await expect(load()).rejects.toThrow('offline');
    await expect(load()).resolves.toBe(2);
    await expect(load()).resolves.toBe(2);
    expect(calls).toBe(2);
  });
});

describe('drawing a Mermaid diagram', () => {
  const scratch = (): HTMLElement => {
    const element = document.createElement('div');
    document.body.append(element);
    return element;
  };

  it('draws the source in the scheme, laid out at its fixed width inside the scratch element', async () => {
    const at = scratch();
    const laidOut: { width: string; inside: boolean; theme: DiagramTheme }[] = [];
    const draw = drawWith((_id, source, theme, container) => {
      laidOut.push({ width: container.style.width, inside: at.contains(container), theme });
      return Promise.resolve(`<svg><text>${source}</text></svg>`);
    });
    const diagram = await draw('graph TD', { scheme: 'dark', scratch: at });
    expect(diagram).toEqual({ svg: '<svg><text>graph TD</text></svg>' });
    expect(laidOut).toEqual([{ width: '640px', inside: true, theme: 'dark' }]);
    // Nothing is left behind in the scratch element once drawn.
    expect(at.childElementCount).toBe(0);
    at.remove();
  });

  it('draws each diagram under an id no other drawing has', async () => {
    const at = scratch();
    const draw = drawWith(drawText);
    const first = await draw('graph TD', { scheme: 'light', scratch: at });
    const second = await draw('graph TD', { scheme: 'light', scratch: at });
    expect(first).not.toEqual(second);
    at.remove();
  });

  it('rejects with Mermaid’s own error where it cannot draw the source, leaving nothing behind', async () => {
    const at = scratch();
    await expect(
      drawWith(drawText)('bad diagram', { scheme: 'light', scratch: at }),
    ).rejects.toThrow('Parse error on line 1: expecting a diagram type.');
    expect(at.childElementCount).toBe(0);
    at.remove();
  });
});

describe('a drawn Mermaid diagram', () => {
  const show = (props: Partial<ComponentProps<typeof DrawnDiagram>>) =>
    render(<DrawnDiagram drawing={{ state: 'drawing' }} name="Notes" mayEdit={false} {...props} />);

  it('draws the SVG Mermaid drew straight onto the rect', () => {
    show({ drawing: { state: 'drawn', drawn: { svg: '<svg role="img"><text>A</text></svg>' } } });
    expect(screen.getByTestId('mermaid-diagram').querySelector('svg')).toHaveTextContent('A');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('fills the room below the Title with the diagram, scaled to fit and keeping its proportions (ADR 0191)', () => {
    // As Mermaid answers a flowchart: as wide as its rect, but no wider than it was laid out.
    show({
      drawing: {
        state: 'drawn',
        drawn: {
          svg: '<svg width="100%" style="max-width: 200px; background-color: white;" viewBox="0 0 200 100"><text>A</text></svg>',
        },
      },
    });
    const diagram = screen.getByTestId('mermaid-diagram');
    // Filling its positioned room on both axes, whatever the diagram's own size.
    expect(diagram.parentElement).toHaveStyle({ position: 'absolute', inset: '0' });
    expect(diagram).toHaveStyle({ width: '100%', height: '100%' });
    const svg = diagram.querySelector('svg');
    expect(svg).toHaveStyle({ width: '100%', height: '100%', maxWidth: 'none' });
    // Mermaid's own styling of the SVG is kept.
    expect(svg).toHaveStyle({ backgroundColor: 'rgb(255, 255, 255)' });
    // Scaled to meet the rect on its limiting axis, never stretched or clipped.
    expect(svg).toHaveAttribute('preserveAspectRatio', 'xMidYMid meet');
    expect(svg).toHaveAttribute('viewBox', '0 0 200 100');
  });

  it('scales a diagram that declares its size but no view box, from that size', () => {
    show({
      drawing: {
        state: 'drawn',
        drawn: { svg: '<svg width="300" height="120"><text>A</text></svg>' },
      },
    });
    const svg = screen.getByTestId('mermaid-diagram').querySelector('svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 300 120');
    expect(svg).toHaveStyle({ width: '100%', height: '100%' });
  });

  it('reads a declared size given in px as that many user units', () => {
    show({
      drawing: {
        state: 'drawn',
        drawn: { svg: '<svg width="300px" height="120px"><text>A</text></svg>' },
      },
    });
    const svg = screen.getByTestId('mermaid-diagram').querySelector('svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 300 120');
  });

  it.each([
    ['100%', '120'],
    ['300', '50%'],
    ['20em', '120'],
    ['300', '3cm'],
  ])(
    'makes no view box from a declared size of %j by %j, which is not in user units',
    (width, height) => {
      show({
        drawing: {
          state: 'drawn',
          drawn: { svg: `<svg width="${width}" height="${height}"><text>A</text></svg>` },
        },
      });
      const svg = screen.getByTestId('mermaid-diagram').querySelector('svg');
      expect(svg).not.toHaveAttribute('viewBox');
    },
  );

  it('fits a diagram drawn again in place of another', () => {
    const { rerender } = show({
      drawing: { state: 'drawn', drawn: { svg: '<svg viewBox="0 0 10 10"><text>A</text></svg>' } },
    });
    rerender(
      <DrawnDiagram
        drawing={{
          state: 'drawn',
          drawn: { svg: '<svg viewBox="0 0 40 10"><text>B</text></svg>' },
        }}
        name="Notes"
        mayEdit={false}
      />,
    );
    const svg = screen.getByTestId('mermaid-diagram').querySelector('svg');
    expect(svg).toHaveTextContent('B');
    expect(svg).toHaveAttribute('preserveAspectRatio', 'xMidYMid meet');
    expect(svg).toHaveStyle({ height: '100%' });
  });

  it('keeps its notes in flow, at the top of the room', () => {
    show({ drawing: { state: 'drawn', drawn: 'empty' } });
    expect(screen.getByRole('note').parentElement).toHaveStyle({ position: 'relative' });
  });

  describe('in a room with no height of its own, as a list of presented notes is', () => {
    /** The rooms the stand-in observer watches, each with the call that tells it of a resize. */
    const watched: { readonly room: Element; readonly told: () => void }[] = [];
    class RoomObserver {
      private readonly told: () => void;
      constructor(told: () => void) {
        this.told = told;
      }
      observe(room: Element): void {
        watched.push({ room, told: this.told });
      }
      disconnect(): void {
        watched.length = 0;
      }
    }

    /** How tall the diagram is drawn in flow, as wide as its room. */
    const IN_FLOW = 300;

    /**
     * Draw a diagram in a room whose container gives it the height `own()`,
     * and which is laid out at all while `shown()`, as one under
     * `display: none` is not. jsdom lays nothing out, so this lays the room
     * out as a browser does: a drawing in flow is `IN_FLOW` tall and grows the
     * room to at least that, and one positioned over the room adds nothing.
     */
    const drawIn = (own: () => number, shown: () => boolean = () => true) => {
      const room = document.createElement('div');
      const inFlow = (): boolean => {
        const drawn = room.firstElementChild;
        return drawn instanceof HTMLElement && drawn.style.position !== 'absolute';
      };
      Object.defineProperty(room, 'clientHeight', {
        get: () => (shown() ? (inFlow() ? Math.max(own(), IN_FLOW) : own()) : 0),
      });
      Object.defineProperty(room, 'getClientRects', {
        value: () => ({ length: shown() ? 1 : 0 }),
      });
      document.body.append(room);
      render(
        <DrawnDiagram
          drawing={{ state: 'drawn', drawn: { svg: '<svg viewBox="0 0 100 300"></svg>' } }}
          name="Notes"
          mayEdit={false}
        />,
        { container: room },
      );
      Object.defineProperty(screen.getByTestId('mermaid-diagram').parentElement, 'offsetHeight', {
        get: () => (!shown() ? 0 : inFlow() ? IN_FLOW : own()),
      });
      return room;
    };

    /** Tell every watched room it was resized. */
    const resized = (): void => {
      act(() => watched.forEach(({ told }) => told()));
    };

    beforeEach(() => {
      vi.stubGlobal('ResizeObserver', RoomObserver);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      watched.length = 0;
      document.body.replaceChildren();
    });

    it('draws the diagram in flow, as wide as the room, rather than in a room of no height', () => {
      drawIn(() => 0);
      const diagram = screen.getByTestId('mermaid-diagram');
      expect(diagram.parentElement).toHaveStyle({ position: 'relative' });
      expect(diagram.querySelector('svg')).toHaveStyle({ width: '100%', height: 'auto' });
    });

    it('fills a room that has a height, and stays drawn in flow in one only its drawing sizes', () => {
      let own = 300;
      drawIn(() => own);
      const diagram = screen.getByTestId('mermaid-diagram');
      expect(diagram.parentElement).toHaveStyle({ position: 'absolute' });
      expect(diagram.querySelector('svg')).toHaveStyle({ height: '100%' });
      // A room that loses its height draws the diagram in flow ...
      own = 0;
      resized();
      expect(diagram.parentElement).toHaveStyle({ position: 'relative' });
      // ... and a room as tall as that drawing is its drawing's, so it stays.
      resized();
      expect(diagram.parentElement).toHaveStyle({ position: 'relative' });
      // A room taller than the drawing has a height of its own, which it fills.
      own = 400;
      resized();
      expect(diagram.parentElement).toHaveStyle({ position: 'absolute' });
    });

    it('fills its room again once given a height shorter than the drawing in flow (ADR 0191)', () => {
      // A wide, short rect, Resized to the Closed Size floor and back.
      let own = 100;
      drawIn(() => own);
      const diagram = screen.getByTestId('mermaid-diagram');
      expect(diagram.parentElement).toHaveStyle({ position: 'absolute' });
      own = 0;
      resized();
      expect(diagram.parentElement).toHaveStyle({ position: 'relative' });
      // Drawn in flow, the room grows to the drawing, yet its own height is
      // shorter than that: the diagram is scaled down to fit it, drawn whole.
      own = 100;
      resized();
      expect(diagram.parentElement).toHaveStyle({ position: 'absolute' });
      expect(diagram.querySelector('svg')).toHaveStyle({ height: '100%' });
    });

    it('fills its room again once shown after being hidden, as an inactive Open Space is', () => {
      let own = 300;
      let shown = true;
      drawIn(
        () => own,
        () => shown,
      );
      const diagram = screen.getByTestId('mermaid-diagram');
      expect(diagram.parentElement).toHaveStyle({ position: 'absolute' });
      // Hidden, the room and its drawing are laid out at no height ...
      shown = false;
      own = 0;
      resized();
      // ... and shown again, the room has its height back, which a tall
      // diagram drawn in flow would overflow.
      shown = true;
      own = 300;
      resized();
      expect(diagram.parentElement).toHaveStyle({ position: 'absolute' });
    });
  });

  it('says an empty diagram is empty, naming Edit only where Edit is offered', () => {
    show({ drawing: { state: 'drawn', drawn: 'empty' }, mayEdit: true });
    expect(screen.getByRole('note')).toHaveTextContent(
      /^This diagram is empty\. Edit it to write its Mermaid source\.$/u,
    );
    cleanup();
    show({ drawing: { state: 'drawn', drawn: 'empty' }, mayEdit: false });
    expect(screen.getByRole('note')).toHaveTextContent(/^This diagram is empty\.$/u);
  });

  it('says why a diagram cannot be drawn in Mermaid’s words, its lines kept as written', () => {
    show({
      drawing: {
        state: 'failed',
        error: new Error('Parse error on line 2:\ngraph TD A--\n-----------^\nExpecting NODE'),
      },
    });
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('This diagram cannot be drawn. Parse error on line 2:');
    expect(note).toHaveStyle({ whiteSpace: 'pre-wrap' });
    expect(note.textContent).toContain('graph TD A--\n-----------^\nExpecting NODE');
  });

  it.each([new Error(' '), 'offline', undefined])(
    'says a failure Mermaid gives no words for, %j, in its own',
    (error) => {
      show({ drawing: { state: 'failed', error } });
      expect(screen.getByRole('note')).toHaveTextContent(
        /^This diagram cannot be drawn\. Mermaid could not draw it\.$/u,
      );
    },
  );

  it('says it is drawing while Mermaid draws', () => {
    show({ drawing: { state: 'drawing' } });
    expect(screen.getByRole('status', { name: 'Drawing diagram' })).toBeInTheDocument();
  });

  it('begins an edit from a press on it where one is offered, out of the tab order', () => {
    const begin = vi.fn();
    show({
      drawing: { state: 'drawn', drawn: { svg: '<svg></svg>' } },
      mayEdit: true,
      edit: { label: 'Edit Mermaid source of Notes', begin },
    });
    const press = screen.getByRole('button', { name: 'Edit Mermaid source of Notes' });
    expect(press).toHaveAttribute('tabindex', '-1');
    fireEvent.click(press);
    expect(begin).toHaveBeenCalledTimes(1);
    cleanup();
    show({ drawing: { state: 'drawn', drawn: { svg: '<svg></svg>' } }, mayEdit: true });
    expect(screen.queryByRole('button')).toBeNull();
  });
});
