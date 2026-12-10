import { z } from 'zod';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  assetRefSchema,
  definePlugin,
  type Answer,
  type AssetRef,
} from '@project/resource-api/domain';
import {
  defineSourceEditedView,
  type SourceDrawAt,
  type SourceDrawnProps,
  type SourceScheme,
} from '@project/resource-api/view';
import { renderPlugin, type RenderPluginOptions } from '@project/resource-api/view/testing';

const TEXT_REF: AssetRef = '/assets/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const SAVED_REF: AssetRef = '/assets/BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA';
const UNREAD_REF: AssetRef = '/assets/CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCA';

/**
 * The least plugin the module serves: content naming one text asset, and Map
 * content keeping more than whether it is Open, so Open and Close are seen to
 * keep the rest.
 */
const notePlugin = definePlugin({
  apiVersion: 1,
  kind: 'note',
  name: 'Note Resource',
  listName: 'Note Resources',
  referenceName: null,
  content: z.object({ url: assetRefSchema }).strict(),
  newContent: { url: TEXT_REF },
  mapContent: {
    schema: z.object({ open: z.boolean(), tint: z.string() }).strict(),
    default: { open: false, tint: 'plain' },
  },
});

type NoteContent = z.infer<typeof notePlugin.content>;
type NoteMapContent = z.infer<typeof notePlugin.mapContent.schema>;

const content: NoteContent = { url: TEXT_REF };
const open: NoteMapContent = { open: true, tint: 'warm' };
const closed: NoteMapContent = { open: false, tint: 'warm' };

const NAMES = {
  source: 'Note source',
  content: 'This note cannot be read.',
  uneditable: 'This note cannot be read, so it cannot be edited.',
  unsaved: 'The note could not be saved.',
} as const;

function NoteGlyph() {
  return <svg />;
}

/** Every drawing state `Drawn` was handed, in order. */
const seen: string[] = [];

beforeEach(() => {
  seen.length = 0;
});

/** Open content drawn as plain text, with its state and what it was handed in data attributes. */
function DrawnText({ drawing, name, mayEdit, edit }: SourceDrawnProps<string>) {
  seen.push(drawing.state);
  return (
    <div data-testid="drawn" data-state={drawing.state} data-name={name} data-may-edit={mayEdit}>
      {drawing.state === 'drawn'
        ? drawing.drawn
        : drawing.state === 'failed'
          ? `failed: ${String(drawing.error)}`
          : null}
      {edit !== undefined && <button type="button" aria-label={edit.label} onClick={edit.begin} />}
    </div>
  );
}

/** The view with no `draw`: its Open content is the text itself. */
const plainView = defineSourceEditedView(notePlugin, {
  mediaType: 'text/x-note',
  names: NAMES,
  Glyph: NoteGlyph,
  Drawn: DrawnText,
});

/** One call `draw` was given, and whether its scratch element was in the document then. */
interface DrawCall {
  readonly text: string;
  readonly scheme: SourceScheme;
  readonly scratch: HTMLElement;
  readonly mounted: boolean;
}

/**
 * A view whose `draw` records each call and answers as `answer` says: by
 * default the scheme and the text, at once.
 */
const drawnView = (
  answer: (text: string, at: SourceDrawAt) => Promise<string> = (text, { scheme }) =>
    Promise.resolve(`${scheme}: ${text}`),
) => {
  const calls: DrawCall[] = [];
  const view = defineSourceEditedView(notePlugin, {
    mediaType: 'text/x-note',
    names: NAMES,
    Glyph: NoteGlyph,
    draw: (text, at) => {
      calls.push({ text, scheme: at.scheme, scratch: at.scratch, mounted: at.scratch.isConnected });
      return answer(text, at);
    },
    Drawn: DrawnText,
  });
  return { view, calls };
};

const reading = (texts: Record<string, string>) => ({
  url: (ref: AssetRef) => `blob:test${ref}`,
  read: (ref: AssetRef) =>
    Promise.resolve(
      texts[ref] === undefined
        ? { refused: 'That text is not stored here.' }
        : new Blob([texts[ref]], { type: 'text/x-note' }),
    ),
});

/** A Blob's bytes as text; jsdom's Blob has no `text()`. */
const textOf = (blob: Blob): Promise<string> =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(z.string().parse(reader.result));
    reader.readAsText(blob);
  });

/** Let every answer already given settle, inside `act`. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

/** An Edit size the Map stores, so an edit begins at once, measuring nothing (ADR 0178). */
const STORED_EDIT_SIZE = { width: 640, height: 360 };
const editable = { content: true, map: true, claim: true, store: true } as const;

/**
 * A colour scheme set on the document root, as the canvas sets its own. jsdom
 * does not inherit `color-scheme`, so each rule names every element under the root.
 */
const schemes = document.createElement('style');
schemes.textContent = [
  ":root[data-scheme='dark'], :root[data-scheme='dark'] * { color-scheme: dark; }",
  ":root[data-scheme='both'], :root[data-scheme='both'] * { color-scheme: light dark; }",
].join('\n');
document.head.append(schemes);

afterEach(async () => {
  // A view still mounted reads the root again when it changes.
  await act(async () => {
    delete document.documentElement.dataset['scheme'];
    await Promise.resolve();
  });
});

describe('a source-edited view’s declaration', () => {
  it('is the plugin’s kind and glyph, created from the Command Dock as its new content', async () => {
    expect(plainView.kind).toBe('note');
    expect(plainView.Glyph).toBe(NoteGlyph);
    const created: unknown[] = [];
    expect(plainView.creates?.map(({ from }) => from)).toEqual(['dock']);
    const [creation] = plainView.creates ?? [];
    if (creation?.from !== 'dock') return;
    await creation.run({
      create: (items) => {
        created.push(...items);
        return Promise.resolve('completed');
      },
      assets: reading({}),
      report: () => undefined,
    });
    expect(created).toEqual([{ content: { url: TEXT_REF } }]);
  });

  it('offers no creation for a plugin with no new content', () => {
    const { newContent: _none, ...withoutNew } = notePlugin;
    const view = defineSourceEditedView(withoutNew, {
      mediaType: 'text/x-note',
      names: NAMES,
      Glyph: NoteGlyph,
      Drawn: DrawnText,
    });
    expect(view.creates).toEqual([]);
  });
});

describe('a source-edited view, Open and Closed', () => {
  it('draws its Title and its glyph when Closed, reading nothing and offering nothing', async () => {
    const read = vi.fn(reading({ [TEXT_REF]: 'Hidden' }).read);
    renderPlugin(plainView.View, { content, map: closed, title: 'Notes', assets: { read } });
    expect(screen.getByTestId('plugin-title')).toHaveTextContent('Notes');
    expect(screen.getByRole('img', { name: 'Note Resource' })).toBeInTheDocument();
    await settle();
    expect(read).not.toHaveBeenCalled();
    expect(screen.queryByTestId('drawn')).toBeNull();
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it.each([
    ['without a `draw`', () => plainView.View],
    ['with a `draw`', () => drawnView().view.View],
  ])('draws its Title row first when Closed, %s', (_, View) => {
    renderPlugin(View(), { content, map: closed, title: 'Notes' });
    const root = document.querySelector('[data-open]');
    const first = root?.firstElementChild;
    expect(first?.children).toHaveLength(1);
    expect(first?.firstElementChild).toBe(screen.getByTestId('plugin-title'));
  });

  it('mounts no scratch element without a `draw`', () => {
    renderPlugin(plainView.View, { content, map: closed, title: 'Notes' });
    expect(document.querySelector('[data-open] [aria-hidden="true"]')).toBeNull();
  });

  it('draws the text it reads when Open, in the same render, without a `draw`', async () => {
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: 'The whole text.' }),
    });
    const drawn = await screen.findByTestId('drawn');
    expect(drawn).toHaveTextContent('The whole text.');
    expect(drawn).toHaveAttribute('data-name', 'Notes');
    expect(seen).not.toContain('drawing');
    expect(screen.queryByRole('img', { name: 'Note Resource' })).toBeNull();
  });

  it('draws a note in the plugin’s words and offers no Edit when its text cannot be read', async () => {
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({}),
    });
    expect(await screen.findByRole('note')).toHaveTextContent(
      'This note cannot be read. That text is not stored here.',
    );
    expect(screen.queryByRole('button', { name: 'Edit Resource Notes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close Resource Notes' })).toBeEnabled();
  });

  it('draws a note when reading rejects, and reads again on a later Open', async () => {
    let readable = false;
    const rendered = renderPlugin(plainView.View, {
      content,
      map: closed,
      title: 'Notes',
      grants: { map: true },
      assets: {
        read: () =>
          readable ? Promise.resolve(new Blob(['Text'])) : Promise.reject(new Error('timeout')),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open Resource Notes' }));
    expect(await screen.findByRole('note')).toHaveTextContent(
      'This note cannot be read. Reading it failed.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close Resource Notes' }));
    await screen.findByRole('button', { name: 'Open Resource Notes' });
    readable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Open Resource Notes' }));
    expect(await screen.findByTestId('drawn')).toHaveTextContent('Text');
    expect(rendered.commits.map).toEqual([open, closed, open]);
  });

  it('Opens and Closes with one Map content commit each, keeping the rest of the Map content', async () => {
    const rendered = renderPlugin(plainView.View, {
      content,
      map: closed,
      title: 'Notes',
      grants: { map: true },
      // A read that never answers: Opening waits for nothing (ADR 0178).
      assets: { read: () => new Promise<never>(() => undefined) },
    });
    const control = screen.getByRole('button', { name: 'Open Resource Notes' });
    control.focus();
    expect(screen.getByRole('img', { name: 'Note Resource' })).toBeInTheDocument();
    fireEvent.click(control);
    expect(rendered.commits.map).toEqual([open]);
    const close = await screen.findByRole('button', { name: 'Close Resource Notes' });
    // One command whose name swaps, so focus stays on it.
    expect(close).toBe(control);
    expect(close).toHaveFocus();
    expect(screen.queryByRole('img', { name: 'Note Resource' })).toBeNull();
    fireEvent.click(close);
    const reopened = await screen.findByRole('button', { name: 'Open Resource Notes' });
    expect(reopened).toBe(control);
    expect(reopened).toHaveFocus();
    expect(rendered.commits.map).toEqual([open, closed]);
  });

  it('says why an Open was refused', async () => {
    renderPlugin(plainView.View, {
      content,
      map: closed,
      title: 'Notes',
      grants: { map: true },
      answer: { refused: 'Not now.' },
      assets: reading({ [TEXT_REF]: 'Text' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open Resource Notes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not now.');
  });

  it('publishes the same rail commands when the host hands it equal content, Map content and Edit size again', async () => {
    // A host parses content and Map content afresh on every render, and redraws
    // its rail on each change, so new commands for equal values loop forever.
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    expect(await screen.findByTestId('drawn')).toHaveTextContent('Old');
    const idle = rendered.railChanges();
    rendered.changeContent({ ...content });
    rendered.changeMap({ ...open });
    expect(rendered.railChanges()).toBe(idle);

    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    await screen.findByRole('textbox', { name: 'Note source of Notes' });
    const editing = rendered.railChanges();
    rendered.changeContent({ ...content });
    rendered.changeMap({ ...open });
    expect(rendered.railChanges()).toBe(editing);
  });

  it('publishes the same rail commands while the author types', async () => {
    // The commands read whether an edit runs, holds its Claim and Saves, not its draft.
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    const source = await screen.findByRole('textbox', { name: 'Note source of Notes' });
    const editing = rendered.railChanges();
    fireEvent.change(source, { target: { value: 'New' } });
    fireEvent.change(source, { target: { value: 'Newer' } });
    expect(source).toHaveValue('Newer');
    expect(rendered.railChanges()).toBe(editing);
  });
});

describe('editing a source-edited view', () => {
  it.each([{}, { editSize: STORED_EDIT_SIZE }])(
    'explains a refused editor Claim with Edit size %j',
    async (sizing) => {
      renderPlugin(plainView.View, {
        content,
        map: open,
        title: 'Notes',
        grants: editable,
        assets: reading({ [TEXT_REF]: 'Old' }),
        claimRefused: true,
        ...sizing,
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Another change is still being made. Try again when it ends.',
      );
      expect(screen.queryByRole('textbox')).toBeNull();
    },
  );

  it('takes its Claim and focuses the editor when an Edit size is stored', async () => {
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    expect(rendered.commits.claims.editors).toEqual([true]);
    expect(screen.getByRole('textbox', { name: 'Note source of Notes' })).toHaveFocus();
  });

  it.each([open, closed])(
    'takes and focuses an edit without measuring an editor size, Map content %j',
    async (mapContent) => {
      const width = vi.spyOn(HTMLTextAreaElement.prototype, 'offsetWidth', 'get');
      const height = vi.spyOn(HTMLTextAreaElement.prototype, 'offsetHeight', 'get');
      try {
        const rendered = renderPlugin(plainView.View, {
          content,
          map: mapContent,
          title: 'Notes',
          grants: editable,
          assets: reading({ [TEXT_REF]: 'Old' }),
        });
        fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
        const editor = await screen.findByRole('textbox');
        expect(editor).toHaveFocus();
        expect(width.mock.contexts).not.toContain(editor);
        expect(height.mock.contexts).not.toContain(editor);
        fireEvent.change(editor, { target: { value: 'A different draft' } });
        expect(screen.getByRole('textbox')).toBe(editor);
        fireEvent.keyDown(editor, { key: 'Escape' });
        expect(rendered.commits.map).toEqual([]);
      } finally {
        width.mockRestore();
        height.mockRestore();
      }
    },
  );

  it('ends an edit whose Claim is refused as it begins, so a later Edit begins', async () => {
    for (const sized of [{ editSize: STORED_EDIT_SIZE }, {}]) {
      let refusing = true;
      let asked = 0;
      const rendered = renderPlugin(plainView.View, {
        ...sized,
        content,
        map: closed,
        title: 'Notes',
        grants: editable,
        get claimRefused() {
          asked += 1;
          return refusing;
        },
        assets: reading({ [TEXT_REF]: 'Old' }),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
      await waitFor(() => expect(asked).toBe(1));
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Another change is still being made. Try again when it ends.',
      );
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(document.querySelector('[data-open]')).toHaveAttribute('data-open', 'false');
      expect(screen.getByRole('button', { name: 'Open Resource Notes' })).toBeEnabled();
      refusing = false;
      fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
      expect(await screen.findByRole('textbox', { name: 'Note source of Notes' })).toHaveValue(
        'Old',
      );
      expect(screen.queryByRole('alert')).toBeNull();
      expect(rendered.commits.claims.taken).toBe(1);
      rendered.unmount();
    }
  });

  it('draws Edit with Lucide’s Pencil, at 14px and hidden', async () => {
    renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    const glyph = (name: string) => {
      const svg = screen.getByRole('button', { name }).querySelector('svg');
      expect(svg).toHaveAttribute('width', '14');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      return {
        lines: Array.from(svg?.querySelectorAll('path') ?? [], (path) => path.getAttribute('d')),
        stroke: svg?.getAttribute('stroke-width'),
      };
    };
    await screen.findByRole('button', { name: 'Edit Resource Notes' });
    expect(glyph('Edit Resource Notes').lines).toEqual([
      'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
      'm15 5 4 4',
    ]);
  });

  it('begins an edit from a press on its selected content', async () => {
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      selected: true,
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    expect(await screen.findByTestId('drawn')).toHaveAttribute('data-may-edit', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Note source of Notes' }));
    expect(screen.getByRole('textbox')).toHaveValue('Old');
  });

  it('offers no press on content that is not selected', async () => {
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    expect(await screen.findByTestId('drawn')).toHaveAttribute('data-may-edit', 'true');
    expect(screen.queryByRole('button', { name: 'Edit Note source of Notes' })).toBeNull();
  });
});

describe('saving a source-edited view', () => {
  it('Saves by storing the text with `\\n` endings as its media type, then committing its URL, and releases its Claim', async () => {
    const stored: Blob[] = [];
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: {
        ...reading({ [TEXT_REF]: 'Old' }),
        store: (bytes) => {
          stored.push(bytes);
          return Promise.resolve(SAVED_REF);
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    const editor = screen.getByRole('textbox', { name: 'Note source of Notes' });
    expect(editor).toHaveValue('Old');
    fireEvent.change(editor, { target: { value: 'New\r\nline' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await screen.findByRole('button', { name: 'Edit Resource Notes' });
    expect(stored.map(({ type }) => type)).toEqual(['text/x-note']);
    expect(await Promise.all(stored.map(textOf))).toEqual(['New\nline']);
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
    expect(rendered.commits.claims.released).toBe(1);
    // The text it stored is known, so it is drawn without reading it back.
    expect(screen.getByTestId('drawn')).toHaveTextContent('New line');
  });

  it('Saves nothing and ends the edit for an unchanged draft of a text stored with `\\r\\n` endings', async () => {
    const store = vi.fn(() => Promise.resolve(SAVED_REF));
    const rendered = renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old\r\nline' }), store },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await screen.findByRole('button', { name: 'Edit Resource Notes' });
    expect(store).not.toHaveBeenCalled();
    expect(rendered.commits.content).toEqual([]);
  });

  it('keeps the draft up when the store is refused, and commits nothing', async () => {
    const rendered = renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: {
        ...reading({ [TEXT_REF]: 'Old' }),
        store: () => Promise.resolve({ refused: 'The text could not be stored.' }),
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The text could not be stored.');
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
    expect(rendered.commits.content).toEqual([]);
    expect(rendered.commits.claims.released).toBe(0);
  });

  it('keeps the draft up when the content commit is refused', async () => {
    const rendered = renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      answer: { refused: 'No.' },
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', ctrlKey: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('No.');
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
  });

  it('keeps the draft up and Save available again when the store rejects, in the plugin’s words', async () => {
    let stores = 0;
    const rendered = renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: {
        ...reading({ [TEXT_REF]: 'Old' }),
        store: () => {
          stores += 1;
          return stores === 1 ? Promise.reject(new Error('502')) : Promise.resolve(SAVED_REF);
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The note could not be saved. Your draft is kept; Save again to retry.',
    );
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
    expect(screen.getByRole('button', { name: 'Save Resource Notes' })).toBeEnabled();
    expect(rendered.commits.content).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await screen.findByRole('button', { name: 'Edit Resource Notes' });
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
  });

  it('keeps editing what was typed while a Save was under way', async () => {
    const storing = Promise.withResolvers<AssetRef>();
    const rendered = renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => storing.promise },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'First' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    expect(screen.getByRole('button', { name: 'Save Resource Notes' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel editing Resource Notes' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'First and more' } });
    storing.resolve(SAVED_REF);
    await waitFor(() => expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save Resource Notes' })).toBeEnabled(),
    );
    expect(screen.getByRole('textbox')).toHaveValue('First and more');
    expect(rendered.commits.claims.released).toBe(0);
  });

  it('Saves a draft whose content changed meanwhile to text it cannot read', async () => {
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    rendered.changeContent({ url: UNREAD_REF });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await screen.findByRole('button', { name: 'Edit Resource Notes' });
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
    expect(rendered.commits.claims).toEqual({ taken: 1, released: 1, editors: [true] });
  });

  it('keeps its draft and Claim while authoring is withdrawn, and Saves once it returns', async () => {
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    rendered.withdraw(true);
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
    expect(screen.queryByRole('button', { name: 'Save Resource Notes' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', ctrlKey: true });
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
    expect(rendered.commits.claims.released).toBe(0);
    rendered.withdraw(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await screen.findByRole('button', { name: 'Edit Resource Notes' });
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
    expect(rendered.commits.claims).toEqual({ taken: 1, released: 1, editors: [true] });
  });
});

describe('leaving an edit of a source-edited view', () => {
  it('Cancels without committing, releasing each Claim, and Escape discards nothing', async () => {
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    expect(screen.getByRole('textbox')).toHaveValue('Old');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(rendered.commits.content).toEqual([]);
    expect(rendered.commits.claims).toEqual({ taken: 2, released: 2, editors: [true, true] });
  });

  it('ignores Cancel while a Save is under way, so a refused Save keeps its draft', async () => {
    const storing = Promise.withResolvers<{ readonly refused: string }>();
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => storing.promise },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    expect(screen.getByRole('button', { name: 'Cancel editing Resource Notes' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
    storing.resolve({ refused: 'Not stored.' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Not stored.');
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
  });

  it('keeps editing when a Close from elsewhere arrives mid-edit (ADR 0178)', async () => {
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    rendered.changeMap(closed);
    expect(screen.getByRole('textbox', { name: 'Note source of Notes' })).toHaveValue('Draft');
    expect(rendered.commits.claims.released).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
    expect(document.querySelector('[data-open]')).toHaveAttribute('data-open', 'false');
  });
});

describe('a source-edited view and its host’s editor outlet', () => {
  it('draws its source editor through the outlet', async () => {
    renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    expect(screen.queryByTestId('editor-outlet')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    expect(screen.getByTestId('editor-outlet')).toContainElement(
      screen.getByRole('textbox', { name: 'Note source of Notes' }),
    );
  });

  it('registers its edit while it runs, holding the Claim, and withdraws it when the edit ends', async () => {
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    const edit = await screen.findByRole('button', { name: 'Edit Resource Notes' });
    expect(rendered.edits()).toEqual([]);
    fireEvent.click(edit);
    expect(rendered.edits()).toEqual([{ resource: 'resource', holdsClaim: true }]);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(rendered.edits()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    expect(rendered.edits()).toEqual([{ resource: 'resource', holdsClaim: true }]);
    await waitFor(() => expect(rendered.edits()).toEqual([]));
  });

  it('hands Save and Cancel to the outlet and keeps only Open or Close, unavailable, on the rail', async () => {
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    const outlet = screen.getByTestId('editor-outlet');
    const rail = screen
      .getAllByRole('button')
      .filter((button) => !outlet.contains(button))
      .map((button) => button.getAttribute('aria-label'));
    expect(rail).toEqual(['Close Resource Notes']);
    expect(screen.getByRole('button', { name: 'Close Resource Notes' })).toBeDisabled();
    expect(within(outlet).getByRole('button', { name: 'Save Resource Notes' })).toBeEnabled();
    expect(
      within(outlet).getByRole('button', { name: 'Cancel editing Resource Notes' }),
    ).toBeEnabled();
  });

  it('tells the outlet whether the draft has changed from the text it began from', async () => {
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old\r\nline' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    const outlet = screen.getByTestId('editor-outlet');
    expect(outlet).toHaveAttribute('data-changed', 'false');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    expect(outlet).toHaveAttribute('data-changed', 'true');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Old\nline' } });
    expect(outlet).toHaveAttribute('data-changed', 'false');
  });

  it('shows a refused Save in the outlet, keeping the draft, and a refused Claim on the Resource', async () => {
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: {
        ...reading({ [TEXT_REF]: 'Old' }),
        store: () => Promise.resolve({ refused: 'The text could not be stored.' }),
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    const outlet = screen.getByTestId('editor-outlet');
    expect(await within(outlet).findByRole('alert')).toHaveTextContent(
      'The text could not be stored.',
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
  });

  it('draws an Open Resource’s stored text, not the draft, while it is edited', async () => {
    renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    expect(screen.getByTestId('drawn')).toHaveTextContent('Old');
  });

  it('draws a Closed Resource Closed, with its glyph, while it is edited', async () => {
    renderPlugin(plainView.View, {
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    await screen.findByRole('textbox', { name: 'Note source of Notes' });
    expect(screen.getByRole('img', { name: 'Note Resource' })).toBeInTheDocument();
    expect(screen.queryByTestId('drawn')).toBeNull();
  });

  it('registers an edit with its Claim even without a stored Edit size', async () => {
    const rendered = renderPlugin(plainView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    expect(rendered.edits()).toEqual([{ resource: 'resource', holdsClaim: true }]);
  });

  it('withdraws its edit and releases its Claim when it is unmounted mid-edit', async () => {
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    rendered.unmount();
    expect(rendered.edits()).toEqual([]);
    expect(rendered.commits.claims).toMatchObject({ taken: 1, released: 1 });
  });
});

describe('editing a Closed source-edited view', () => {
  it.each(['Save', 'Mod-Enter'])(
    'begins an edit from Closed, and Cancel and %s leave it Closed (ADR 0178)',
    async (save) => {
      const rendered = renderPlugin(plainView.View, {
        editSize: STORED_EDIT_SIZE,
        content,
        map: closed,
        title: 'Notes',
        grants: editable,
        assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
      });
      const view = () => document.querySelector('[data-open]');
      const source = () => screen.queryByRole('textbox', { name: 'Note source of Notes' });
      const edit = async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
        expect(await screen.findByRole('textbox', { name: 'Note source of Notes' })).toHaveValue(
          'Old',
        );
        expect(view()).toHaveAttribute('data-open', 'false');
        expect(screen.getByRole('button', { name: 'Open Resource Notes' })).toBeDisabled();
      };

      await edit();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
      expect(source()).toBeNull();
      expect(screen.getByRole('img', { name: 'Note Resource' })).toBeInTheDocument();

      await edit();
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'New' } });
      if (save === 'Save')
        fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
      else fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', ctrlKey: true });
      await waitFor(() => expect(source()).toBeNull());
      expect(view()).toHaveAttribute('data-open', 'false');
      expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
      expect(rendered.commits.map).toEqual([]);
      expect(rendered.commits.claims.taken).toBe(2);
      expect(rendered.commits.claims.released).toBe(2);
    },
  );

  it('leaves it Open after a Save where the plugin opens on Save, keeping the rest of the Map content (ADR 0191)', async () => {
    const opening = defineSourceEditedView(notePlugin, {
      mediaType: 'text/x-note',
      names: NAMES,
      Glyph: NoteGlyph,
      Drawn: DrawnText,
      opensOnSave: true,
    });
    const rendered = renderPlugin(opening.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: {
        ...reading({ [TEXT_REF]: 'Old', [SAVED_REF]: 'New' }),
        store: () => Promise.resolve(SAVED_REF),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    await screen.findByRole('textbox');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(rendered.commits.map).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
    expect(rendered.commits.map).toEqual([open]);
    expect(document.querySelector('[data-open]')).toHaveAttribute('data-open', 'true');
    expect(await screen.findByTestId('drawn')).toHaveTextContent('New');
  });

  describe('where the plugin opens on Save (ADR 0191)', () => {
    const opening = defineSourceEditedView(notePlugin, {
      mediaType: 'text/x-note',
      names: NAMES,
      Glyph: NoteGlyph,
      Drawn: DrawnText,
      opensOnSave: true,
    });
    const renderOpening = (
      options: Partial<RenderPluginOptions<NoteContent, NoteMapContent>> = {},
    ) =>
      renderPlugin(opening.View, {
        editSize: STORED_EDIT_SIZE,
        content,
        map: closed,
        title: 'Notes',
        grants: editable,
        assets: {
          ...reading({ [TEXT_REF]: 'Old', [SAVED_REF]: 'New' }),
          store: () => Promise.resolve(SAVED_REF),
        },
        ...options,
      });
    const saveNew = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
      fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'New' } });
      // The Save's commits land as it settles, so it settles inside `act`.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
        await Promise.resolve();
      });
    };

    it('saves the text, ends the edit and says why where Open is refused', async () => {
      const rendered = renderOpening({
        mapCommitting: () => Promise.resolve({ refused: 'Not Open here.' }),
      });
      await saveNew();
      expect(await screen.findByRole('alert')).toHaveTextContent('Not Open here.');
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
      expect(rendered.commits.map).toEqual([open]);
    });

    it('saves the text and ends the edit, saying nothing, where committing Open fails outright', async () => {
      const rendered = renderOpening({
        mapCommitting: () => Promise.reject(new Error('The host could not be reached.')),
      });
      await saveNew();
      await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
      expect(screen.queryByRole('alert')).toBeNull();
      expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
      expect(rendered.commits.map).toEqual([open]);
    });

    it('commits no Open where the author types while the Save runs, so Cancel leaves it Closed', async () => {
      const stored = Promise.withResolvers<AssetRef>();
      const rendered = renderOpening({
        assets: {
          ...reading({ [TEXT_REF]: 'Old', [SAVED_REF]: 'New' }),
          store: () => stored.promise,
        },
      });
      await saveNew();
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Newer' } });
      await act(async () => {
        stored.resolve(SAVED_REF);
        await stored.promise;
      });
      await waitFor(() => expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]));
      expect(screen.getByRole('textbox')).toHaveValue('Newer');
      expect(rendered.commits.map).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(rendered.commits.map).toEqual([]);
      expect(document.querySelector('[data-open]')).toHaveAttribute('data-open', 'false');
    });

    it('ends the edit before committing Open, so nothing can be typed while Open is answered', async () => {
      const opened = Promise.withResolvers<Answer>();
      const rendered = renderOpening({ mapCommitting: () => opened.promise });
      await saveNew();
      await waitFor(() => expect(rendered.commits.map).toEqual([open]));
      expect(screen.queryByRole('textbox')).toBeNull();
      await act(async () => {
        opened.resolve('completed');
        await opened.promise;
      });
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('ends an unchanged edit before committing Open', async () => {
      const opened = Promise.withResolvers<Answer>();
      const rendered = renderOpening({ mapCommitting: () => opened.promise });
      fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
      await screen.findByRole('textbox');
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
        await Promise.resolve();
      });
      await waitFor(() => expect(rendered.commits.map).toEqual([open]));
      expect(screen.queryByRole('textbox')).toBeNull();
      await act(async () => {
        opened.resolve('completed');
        await opened.promise;
      });
    });
  });

  it('begins no edit from Closed, and commits nothing, when its text cannot be read', async () => {
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: reading({}),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This note cannot be read, so it cannot be edited.',
    );
    expect(rendered.commits.map).toEqual([]);
    expect(rendered.commits.claims.taken).toBe(0);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('forgets a refused read once it is not wanted, and reads again for the next Edit', async () => {
    let readable = false;
    const rendered = renderPlugin(plainView.View, {
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: {
        read: () =>
          readable ? Promise.resolve(new Blob(['Text'])) : Promise.reject(new Error('timeout')),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open Resource Notes' }));
    expect(await screen.findByRole('note')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Resource Notes' }));
    await screen.findByRole('button', { name: 'Open Resource Notes' });
    readable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    expect(await screen.findByRole('textbox')).toHaveValue('Text');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rendered.commits.map).toEqual([open, closed]);
  });

  it('reads nothing more for an edit from Closed once its Save lands', async () => {
    const reads: AssetRef[] = [];
    const texts = reading({ [TEXT_REF]: 'Old' });
    const rendered = renderPlugin(plainView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: {
        read: (ref: AssetRef) => {
          reads.push(ref);
          return texts.read(ref);
        },
        store: () => Promise.resolve(SAVED_REF),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    rendered.changeContent({ url: UNREAD_REF });
    await settle();
    expect(reads).toEqual([TEXT_REF]);
  });

  it('finishes one Closed edit read with the Edit size supplied while it was pending', async () => {
    const pending = Promise.withResolvers<Blob>();
    const read = vi.fn(() => pending.promise);
    let sizeStored = false;
    const rendered = renderPlugin<NoteContent, NoteMapContent>(
      ({ surface }) => (
        <plainView.View
          surface={{ ...surface, editSize: sizeStored ? STORED_EDIT_SIZE : undefined }}
        />
      ),
      { content, map: closed, title: 'Notes', grants: editable, assets: { read } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    sizeStored = true;
    rendered.changeMap({ ...closed });
    expect(read).toHaveBeenCalledTimes(1);
    pending.resolve(new Blob(['Requested source']));
    expect(await screen.findByRole('textbox')).toHaveValue('Requested source');
    expect(rendered.commits.claims.editors).toEqual([true]);
  });

  it('drops a pending Closed edit when authoring is withdrawn and later granted again', async () => {
    const pending = Promise.withResolvers<Blob>();
    const read = vi.fn(() => pending.promise);
    const rendered = renderPlugin(plainView.View, {
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: { read },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    expect(read).toHaveBeenCalledTimes(1);
    rendered.withdraw(true);
    rendered.withdraw(false);
    await act(async () => {
      pending.resolve(new Blob(['Requested source']));
      await pending.promise;
    });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(rendered.commits.claims.taken).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    expect(await screen.findByRole('textbox')).toHaveValue('Requested source');
    expect(rendered.commits.claims.taken).toBe(1);
  });

  it('discards a Closed edit request when the Resource changes source during its read', async () => {
    const pending = Promise.withResolvers<Blob>();
    const read = vi.fn((url: AssetRef) =>
      url === TEXT_REF ? pending.promise : Promise.resolve(new Blob(['New source'])),
    );
    const rendered = renderPlugin(plainView.View, {
      content,
      map: closed,
      editSize: STORED_EDIT_SIZE,
      title: 'Notes',
      grants: editable,
      assets: { read },
    });
    const edit = screen.getByRole('button', { name: 'Edit Resource Notes' });
    fireEvent.click(edit);
    expect(read).toHaveBeenCalledWith(TEXT_REF);
    rendered.changeContent({ url: UNREAD_REF });
    await act(async () => {
      pending.resolve(new Blob(['Stale source']));
      await pending.promise;
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(rendered.commits.claims.taken).toBe(0);
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(edit);
    expect(await screen.findByRole('textbox')).toHaveValue('New source');
    expect(rendered.commits.claims.taken).toBe(1);
  });

  it('discards a Closed edit request when the view is handed another Resource during its read', async () => {
    const pending = Promise.withResolvers<Blob>();
    const read = vi.fn(() => pending.promise);
    let resource = 'resource';
    const rendered = renderPlugin<NoteContent, NoteMapContent>(
      ({ surface }) => (
        <plainView.View surface={{ ...surface, resource: { ...surface.resource, id: resource } }} />
      ),
      {
        content,
        map: closed,
        editSize: STORED_EDIT_SIZE,
        title: 'Notes',
        grants: editable,
        assets: { read },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    resource = 'another';
    rendered.changeMap({ ...closed });
    await act(async () => {
      pending.resolve(new Blob(['Stale source']));
      await pending.promise;
    });
    expect(rendered.commits.claims.taken).toBe(0);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('drawing a source-edited view’s Open content', () => {
  it('draws only while Open, an edit or none, with the text read, after its scratch is mounted', async () => {
    const { view, calls } = drawnView();
    const rendered = renderPlugin(view.View, {
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    await settle();
    expect(calls).toEqual([]);
    rendered.changeMap(open);
    expect(await screen.findByTestId('drawn')).toHaveTextContent('light: Old');
    expect(calls.map(({ text, mounted }) => ({ text, mounted }))).toEqual([
      { text: 'Old', mounted: true },
    ]);
    expect(seen[0]).toBe('drawing');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'New' } });
    await settle();
    expect(calls).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await waitFor(() => expect(screen.getByTestId('drawn')).toHaveTextContent('light: New'));
    expect(calls.map(({ text }) => text)).toEqual(['Old', 'New']);
  });

  it('keeps what it drew across Edit, Cancel, Close and Open, drawing it once', async () => {
    const { view, calls } = drawnView();
    renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    expect(await screen.findByTestId('drawn')).toHaveTextContent('light: Old');
    seen.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    expect(screen.getByTestId('drawn')).toHaveTextContent('light: Old');
    fireEvent.click(screen.getByRole('button', { name: 'Close Resource Notes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource Notes' }));
    expect(await screen.findByTestId('drawn')).toHaveTextContent('light: Old');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await screen.findByRole('button', { name: 'Edit Resource Notes' });
    await settle();
    expect(calls).toHaveLength(1);
    expect(seen).not.toContain('drawing');
  });

  it('hands a rejected draw to `Drawn` as failed, keeps nothing, and draws again when next wanted', async () => {
    let calls = 0;
    const failure = new Error('could not draw');
    const { view } = drawnView((text) => {
      calls += 1;
      return calls === 1 ? Promise.reject(failure) : Promise.resolve(`drawn: ${text}`);
    });
    renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    await waitFor(() =>
      expect(screen.getByTestId('drawn')).toHaveAttribute('data-state', 'failed'),
    );
    expect(screen.getByTestId('drawn')).toHaveTextContent('failed: Error: could not draw');
    expect(screen.getByRole('button', { name: 'Edit Resource Notes' })).toBeEnabled();
    await settle();
    expect(calls).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close Resource Notes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource Notes' }));
    // The failure is not shown again while the next draw runs.
    expect(screen.getByTestId('drawn')).toHaveAttribute('data-state', 'drawing');
    expect(await screen.findByText('drawn: Old')).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('keeps a failed draw through an edit, drawing nothing again for it', async () => {
    let calls = 0;
    const { view } = drawnView((text) => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('no')) : Promise.resolve(`drawn: ${text}`);
    });
    renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
    });
    await waitFor(() =>
      expect(screen.getByTestId('drawn')).toHaveAttribute('data-state', 'failed'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    expect(screen.getByTestId('drawn')).toHaveAttribute('data-state', 'failed');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel editing Resource Notes' }));
    await settle();
    expect(screen.getByTestId('drawn')).toHaveAttribute('data-state', 'failed');
    expect(calls).toBe(1);
  });

  it('shows what it kept for a text it returns to after a later draw failed', async () => {
    const { view, calls } = drawnView((text) =>
      text === 'Bad' ? Promise.reject(new Error('no')) : Promise.resolve(`drawn: ${text}`),
    );
    const rendered = renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: 'Good', [UNREAD_REF]: 'Bad' }),
    });
    expect(await screen.findByText('drawn: Good')).toBeInTheDocument();
    rendered.changeContent({ url: UNREAD_REF });
    await waitFor(() =>
      expect(screen.getByTestId('drawn')).toHaveAttribute('data-state', 'failed'),
    );
    rendered.changeContent({ url: TEXT_REF });
    await waitFor(() => expect(screen.getByTestId('drawn')).toHaveTextContent('drawn: Good'));
    await settle();
    expect(calls.map(({ text }) => text)).toEqual(['Good', 'Bad']);
  });

  it('drops an answer that arrives after the text changed', async () => {
    const answers = new Map<string, PromiseWithResolvers<string>>();
    const { view, calls } = drawnView((text) => {
      const answer = Promise.withResolvers<string>();
      answers.set(text, answer);
      return answer.promise;
    });
    const rendered = renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: 'First', [SAVED_REF]: 'Second' }),
    });
    await waitFor(() => expect(answers.has('First')).toBe(true));
    rendered.changeContent({ url: SAVED_REF });
    await waitFor(() => expect(answers.has('Second')).toBe(true));
    await act(async () => {
      answers.get('Second')?.resolve('drawn: Second');
      await Promise.resolve();
    });
    expect(screen.getByTestId('drawn')).toHaveTextContent('drawn: Second');
    // The first text's answer, arriving late, takes nothing's place.
    await act(async () => {
      answers.get('First')?.resolve('drawn: First');
      await Promise.resolve();
    });
    expect(screen.getByTestId('drawn')).toHaveTextContent('drawn: Second');
    // The dropped answer was not kept: returning to the first text draws it again.
    rendered.changeContent({ url: TEXT_REF });
    await waitFor(() =>
      expect(calls.map(({ text }) => text)).toEqual(['First', 'Second', 'First']),
    );
  });

  it('drops an answer that arrives after the scheme changed', async () => {
    const answers: PromiseWithResolvers<string>[] = [];
    const { view, calls } = drawnView(() => {
      const answer = Promise.withResolvers<string>();
      answers.push(answer);
      return answer.promise;
    });
    renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: 'Text' }),
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    act(() => {
      document.documentElement.dataset['scheme'] = 'dark';
    });
    await waitFor(() => expect(calls).toHaveLength(2));
    await act(async () => {
      answers[1]?.resolve('dark answer');
      await Promise.resolve();
    });
    expect(screen.getByTestId('drawn')).toHaveTextContent('dark answer');
    await act(async () => {
      answers[0]?.resolve('light answer');
      await Promise.resolve();
    });
    expect(screen.getByTestId('drawn')).toHaveTextContent('dark answer');
    expect(calls.map(({ scheme }) => scheme)).toEqual(['light', 'dark']);
  });

  it('drops an answer that arrives after it is unmounted', async () => {
    const answer = Promise.withResolvers<string>();
    const { view, calls } = drawnView(() => answer.promise);
    const rendered = renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: 'Text' }),
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    const before = seen.length;
    rendered.unmount();
    await act(async () => {
      answer.resolve('late');
      await Promise.resolve();
    });
    expect(seen).toHaveLength(before);
  });
});

/** The browser's dark-scheme preference, which a test changes, counting who listens to it. */
class BrowserPreference extends EventTarget implements MediaQueryList {
  matches = false;
  readonly media = '(prefers-color-scheme: dark)';
  onchange = null;
  listening = 0;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void {
    this.listening += 1;
    super.addEventListener(type, listener, options);
  }
  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void {
    this.listening -= 1;
    super.removeEventListener(type, listener, options);
  }
  addListener(): never {
    throw new Error('The view listens with addEventListener.');
  }
  removeListener(): never {
    throw new Error('The view listens with addEventListener.');
  }
}

describe('the colour scheme a source-edited view draws in', () => {
  it('draws in its rect’s computed colour scheme, and again when the document root changes it', async () => {
    document.documentElement.dataset['scheme'] = 'dark';
    const { view, calls } = drawnView();
    renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: 'Text' }),
    });
    expect(await screen.findByText('dark: Text')).toBeInTheDocument();
    act(() => {
      delete document.documentElement.dataset['scheme'];
    });
    expect(await screen.findByText('light: Text')).toBeInTheDocument();
    expect(calls.map(({ scheme }) => scheme)).toEqual(['dark', 'light']);
  });

  it('follows the browser’s preference where the rect offers both schemes', async () => {
    const preference = new BrowserPreference();
    const matchMedia = vi.spyOn(window, 'matchMedia').mockReturnValue(preference);
    try {
      document.documentElement.dataset['scheme'] = 'both';
      const { view } = drawnView();
      const rendered = renderPlugin(view.View, {
        content,
        map: open,
        title: 'Notes',
        assets: reading({ [TEXT_REF]: 'Text' }),
      });
      expect(await screen.findByText('light: Text')).toBeInTheDocument();
      act(() => {
        preference.matches = true;
        preference.dispatchEvent(new Event('change'));
      });
      expect(await screen.findByText('dark: Text')).toBeInTheDocument();
      rendered.unmount();
      expect(preference.listening).toBe(0);
    } finally {
      matchMedia.mockRestore();
    }
  });

  it('draws nothing while Closed, even when the colour scheme changes', async () => {
    const { view, calls } = drawnView();
    const rendered = renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: 'Text' }),
    });
    await screen.findByText('light: Text');
    rendered.changeMap(closed);
    await act(async () => {
      document.documentElement.dataset['scheme'] = 'dark';
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls.map(({ scheme }) => scheme)).toEqual(['light']);
  });
});

describe('a source-edited view whose Open content takes no drawing work', () => {
  it('draws the text itself without observing the colour scheme', async () => {
    const preference = new BrowserPreference();
    const matchMedia = vi.spyOn(window, 'matchMedia').mockReturnValue(preference);
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    try {
      renderPlugin(plainView.View, {
        content,
        map: open,
        title: 'Notes',
        assets: reading({ [TEXT_REF]: 'Text' }),
      });
      expect(await screen.findByText('Text')).toBeInTheDocument();
      expect(preference.listening).toBe(0);
      expect(observe).not.toHaveBeenCalledWith(document.documentElement, expect.anything());
    } finally {
      observe.mockRestore();
      matchMedia.mockRestore();
    }
  });

  it('draws what `drawAtOnce` answers in the render that has the text, never calling `draw` for it', async () => {
    const calls: string[] = [];
    const view = defineSourceEditedView(notePlugin, {
      mediaType: 'text/x-note',
      names: NAMES,
      Glyph: NoteGlyph,
      drawAtOnce: (text) => (text.trim() === '' ? 'Nothing to draw.' : undefined),
      draw: (text) => {
        calls.push(text);
        return Promise.resolve(`drawn: ${text}`);
      },
      Drawn: DrawnText,
    });
    const rendered = renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: '  \n', [SAVED_REF]: 'Text' }),
    });
    expect(await screen.findByText('Nothing to draw.')).toBeInTheDocument();
    await settle();
    expect(seen).not.toContain('drawing');
    expect(calls).toEqual([]);
    rendered.changeContent({ url: SAVED_REF });
    expect(await screen.findByText('drawn: Text')).toBeInTheDocument();
    expect(calls).toEqual(['Text']);
  });
});

describe('the scratch element a source-edited view draws in', () => {
  it('is its own unseen, zero-height element for the view’s life, never the document body', async () => {
    const { view, calls } = drawnView();
    const rendered = renderPlugin(view.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old', [SAVED_REF]: 'New' }),
    });
    await screen.findByText('light: Old');
    const scratch = calls[0]?.scratch;
    expect(scratch).not.toBe(document.body);
    expect(scratch).toHaveAttribute('aria-hidden', 'true');
    expect(scratch?.style.height).toBe('0px');
    expect(scratch?.style.overflow).toBe('hidden');
    expect(scratch?.style.visibility).toBe('hidden');
    expect(document.querySelector('[data-open]')?.contains(scratch ?? null)).toBe(true);
    rendered.changeMap(closed);
    expect(scratch?.isConnected).toBe(true);
    rendered.changeMap(open);
    rendered.changeContent({ url: SAVED_REF });
    await screen.findByText('light: New');
    expect(calls.map((call) => call.scratch)).toEqual([scratch, scratch]);
  });
});
