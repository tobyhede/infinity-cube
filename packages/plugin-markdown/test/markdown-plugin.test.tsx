import { fireEvent, screen } from '@testing-library/react';
import { EMPTY_ASSET, lineFeedText, type AssetRef } from '@project/resource-api/domain';
import { renderPlugin } from '@project/resource-api/view/testing';
import {
  markdownPlugin,
  type MarkdownContent,
  type MarkdownMapContent,
} from '@project/plugin-markdown/domain';
import { markdownPluginView } from '@project/plugin-markdown/view';

const TEXT_REF: AssetRef = '/assets/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const SAVED_REF: AssetRef = '/assets/BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA';
const content: MarkdownContent = { url: TEXT_REF };
const open: MarkdownMapContent = { open: true };
const closed: MarkdownMapContent = { open: false };

const reading = (texts: Record<string, string>) => ({
  read: (ref: AssetRef) =>
    Promise.resolve(
      texts[ref] === undefined
        ? { refused: 'That text is not stored here.' }
        : new Blob([texts[ref]], { type: 'text/markdown' }),
    ),
});

/** An Edit size the Map stores, so an edit begins at once, measuring nothing (ADR 0178). */
const STORED_EDIT_SIZE = { width: 640, height: 360 };
const editable = { content: true, map: true, claim: true, store: true } as const;

describe('the Markdown plugin’s domain half', () => {
  it('is Closed where a Map stores nothing, Open where there is no Map, and starts as the empty asset', () => {
    expect(markdownPlugin.mapContent.default).toEqual(closed);
    expect(markdownPlugin.mapContent.withoutMap).toEqual(open);
    expect(markdownPlugin.newContent).toEqual({ url: EMPTY_ASSET });
    expect(markdownPlugin.mayBeTarget).toBe(true);
  });

  it('keeps its text by URL alone, refusing a source, a path or a media type', () => {
    expect(markdownPlugin.content.parse(content)).toEqual(content);
    expect(markdownPlugin.content.safeParse({ source: '# x' }).success).toBe(false);
    expect(
      markdownPlugin.content.safeParse({ path: 'a.md', mediaType: 'text/markdown' }).success,
    ).toBe(false);
    expect(markdownPlugin.content.safeParse({ url: TEXT_REF, source: '' }).success).toBe(false);
    expect(markdownPlugin.content.safeParse({ url: 'https://example.com/a.md' }).success).toBe(
      false,
    );
    expect(markdownPlugin.mapContent.schema.safeParse({ shape: 'pill' }).success).toBe(false);
  });

  it('stores text with `\\n` line endings', () => {
    expect(lineFeedText('a\r\nb\rc\n')).toBe('a\nb\nc\n');
  });
});

describe('the Markdown plugin’s view', () => {
  it('draws its text in full when Open with no commit, leaving out a first heading that repeats its Title', async () => {
    renderPlugin(markdownPluginView.View, {
      content,
      map: open,
      title: 'Notes',
      assets: reading({ [TEXT_REF]: '# Notes\n\nThe whole text.' }),
    });
    const text = await screen.findByTestId('rendered-markdown');
    expect(text).toHaveTextContent('The whole text.');
    // The host leaves out a first heading that only repeats the name drawn above it.
    expect(text).toHaveAttribute('data-drawn-name', 'Notes');
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('draws a note in its own words and offers no Edit when its text cannot be read', async () => {
    renderPlugin(markdownPluginView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: reading({}),
    });
    expect(await screen.findByRole('note')).toHaveTextContent(
      'This text cannot be read. That text is not stored here.',
    );
    expect(screen.queryByRole('button', { name: 'Edit Resource Notes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close Resource Notes' })).toBeEnabled();
  });

  it('begins an edit from a press on its selected text', async () => {
    renderPlugin(markdownPluginView.View, {
      content,
      map: open,
      title: 'Notes',
      selected: true,
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Markdown source of Notes' }));
    expect(screen.getByRole('textbox', { name: 'Markdown source of Notes' })).toHaveValue('Old');
  });

  it.each([
    { text: '', width: 100, height: 50, expected: { width: 480, height: 300 } },
    { text: 'Short', width: 560, height: 50, expected: { width: 560, height: 300 } },
    { text: 'Tall', width: 100, height: 360, expected: { width: 480, height: 400 } },
  ])(
    'floors the automatic editor suggestion per axis for "$text"',
    async ({ text, width, height, expected }) => {
      const measuredWidth = vi.spyOn(HTMLTextAreaElement.prototype, 'offsetWidth', 'get');
      const measuredHeight = vi.spyOn(HTMLTextAreaElement.prototype, 'offsetHeight', 'get');
      measuredWidth.mockReturnValue(width);
      measuredHeight.mockReturnValue(height);
      try {
        const rendered = renderPlugin(markdownPluginView.View, {
          content,
          map: closed,
          title: 'Notes',
          grants: editable,
          assets: reading({ [TEXT_REF]: text }),
        });
        Object.defineProperty(screen.getByTestId('plugin-title').parentElement, 'scrollHeight', {
          value: 40,
        });
        fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
        await screen.findByRole('textbox');
        expect(rendered.commits.claims.editors).toEqual([{}]);
        expect(rendered.commits.suggested).toEqual([expected]);
      } finally {
        measuredWidth.mockRestore();
        measuredHeight.mockRestore();
      }
    },
  );

  it('does not suggest a size over a smaller stored Edit size', async () => {
    const rendered = renderPlugin(markdownPluginView.View, {
      editSize: { width: 320, height: 200 },
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: '' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    await screen.findByRole('textbox');
    expect(rendered.commits.claims.editors).toEqual([{}]);
  });

  it('offers no edit target on its text while it is not selected', async () => {
    renderPlugin(markdownPluginView.View, {
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: { ...reading({ [TEXT_REF]: 'Old' }), store: () => Promise.resolve(SAVED_REF) },
    });
    await screen.findByTestId('rendered-markdown');
    expect(screen.queryByRole('button', { name: 'Edit Markdown source of Notes' })).toBeNull();
  });

  it('draws its kind glyph, named for a screen reader, only while Closed', async () => {
    renderPlugin(markdownPluginView.View, {
      content,
      map: closed,
      title: 'Notes',
      grants: { map: true },
      assets: reading({ [TEXT_REF]: 'Text' }),
    });
    expect(screen.getByRole('img', { name: 'Markdown Resource' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open Resource Notes' }));
    await screen.findByRole('button', { name: 'Close Resource Notes' });
    expect(screen.queryByRole('img', { name: 'Markdown Resource' })).toBeNull();
  });

  it('edits from Closed and Saves its text as Markdown, drawn Closed again with the new URL committed', async () => {
    const stored: string[] = [];
    const rendered = renderPlugin(markdownPluginView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: closed,
      title: 'Notes',
      grants: editable,
      assets: reading({ [TEXT_REF]: 'Old' }),
      storing: (bytes) => {
        stored.push(bytes.type);
        return Promise.resolve(SAVED_REF);
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Resource Notes' }));
    const source = await screen.findByRole('textbox', { name: 'Markdown source of Notes' });
    expect(source).toHaveValue('Old');
    fireEvent.change(source, { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    await screen.findByRole('button', { name: 'Edit Resource Notes' });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.querySelector('[data-open]')).toHaveAttribute('data-open', 'false');
    expect(screen.getByRole('img', { name: 'Markdown Resource' })).toBeInTheDocument();
    expect(stored).toEqual(['text/markdown']);
    expect(rendered.commits.content).toEqual([{ url: SAVED_REF }]);
    expect(rendered.commits.map).toEqual([]);
  });

  it('says in its own words that a Save failed, keeping the draft', async () => {
    renderPlugin(markdownPluginView.View, {
      editSize: STORED_EDIT_SIZE,
      content,
      map: open,
      title: 'Notes',
      grants: editable,
      assets: {
        ...reading({ [TEXT_REF]: 'Old' }),
        store: () => Promise.reject(new Error('502')),
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Resource Notes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The text could not be saved. Your draft is kept; Save again to retry.',
    );
    expect(screen.getByRole('textbox')).toHaveValue('Draft');
  });
});
