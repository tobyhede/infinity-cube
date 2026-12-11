import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_ASSET, type Answer } from '@project/resource-api/domain';
import type { ClaimOptions } from '@project/resource-api/view';
import { markdownPlugin } from '@project/plugin-markdown/domain';
import {
  createSourceEditorDrawerStore,
  DrawerSourceEditor,
  PluginResource,
  PresentedPluginResource,
  SourceEditorDrawerProvider,
  type PluginHostClaim,
  type PluginResourceProps,
} from '../src';
import { textAsset, WithTexts } from './markdown-texts';

/**
 * The Markdown plugin drawn by the application's own hosts (ADR 0142): on the
 * Map with the Map content an entry resolves to, and on the Stage with the
 * value `withoutMap` gives, since the Stage has no Map.
 */
const onTheMap = (overrides: Partial<PluginResourceProps>): PluginResourceProps => ({
  resourceId: 'notes',
  kind: 'markdown',
  title: { title: 'Notes', readOnly: false, onReturnFocus: () => undefined },
  content: markdownPlugin.newContent,
  mapContent: markdownPlugin.mapContent.default,
  outline: 'rectangle',
  state: 'rest',
  graphColor: '#ffc53d',
  readOnly: false,
  operations: { kind: 'markdown' },
  ...overrides,
});

describe('a Markdown Resource drawn by the application', () => {
  it.each([
    { map: 'an authored Map', readOnly: false },
    { map: 'a read-only Map', readOnly: true },
  ])('is Closed when fresh, on $map', async ({ readOnly }) => {
    render(
      <WithTexts>
        <PluginResource
          {...onTheMap({
            readOnly,
            title: { title: 'Notes', readOnly, onReturnFocus: () => undefined },
            operations: readOnly
              ? { kind: 'markdown' }
              : { kind: 'markdown', commitMap: () => Promise.resolve('completed') },
          })}
        />
      </WithTexts>,
    );
    expect(markdownPlugin.newContent).toEqual({ url: EMPTY_ASSET });
    expect(await screen.findByRole('heading', { name: 'Notes' })).toBeVisible();
    expect(document.querySelector('.markdown-resource-body__rendered')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close Resource Notes' })).toBeNull();
  });

  it('draws its text in full on the Stage', async () => {
    render(
      <WithTexts>
        <PresentedPluginResource
          resourceId="notes"
          kind="markdown"
          title="Notes"
          content={{ url: textAsset('# Notes\n\nThe whole text, on the Stage.') }}
        />
      </WithTexts>,
    );
    expect(await screen.findByText('The whole text, on the Stage.')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('commits { open: true } once when Opened (ADR 0178)', async () => {
    const commitMap = vi.fn(() => Promise.resolve<Answer>('completed'));
    render(
      <WithTexts>
        <PluginResource
          {...onTheMap({
            state: 'selected',
            content: { url: textAsset('# Notes') },
            operations: { kind: 'markdown', commitMap },
          })}
        />
      </WithTexts>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Open Resource Notes' }));
    await waitFor(() => expect(commitMap).toHaveBeenCalledTimes(1));
    expect(commitMap).toHaveBeenCalledWith({ open: true });
  });

  it('takes an edit Claim and reveals its source editor in the Editor Drawer', async () => {
    const store = createSourceEditorDrawerStore();
    /** The application's Editor Drawer, reduced to the editor of each edit it is handed. */
    function WithDrawer({ children }: { readonly children: ReactNode }) {
      const edits = useSyncExternalStore(store.subscribe, store.edits);
      return (
        <SourceEditorDrawerProvider store={store}>
          {children}
          {edits.map((edit) => (
            <DrawerSourceEditor key={edit.id} {...edit.editor} />
          ))}
        </SourceEditorDrawerProvider>
      );
    }
    const claim = vi.fn((_owner: symbol, _options?: ClaimOptions): PluginHostClaim => ({
      release: () => undefined,
      exclusively: () => Promise.resolve('busy'),
      unmount: () => undefined,
    }));
    render(
      <WithTexts>
        <WithDrawer>
          <PluginResource
            {...onTheMap({
              state: 'selected',
              title: { title: 'Notes\nSubtitle', readOnly: false, onReturnFocus: () => undefined },
              content: { url: textAsset('# Notes\n\n![Chart](https://example.com/chart.png)') },
              mapContent: { open: true },
              operations: {
                kind: 'markdown',
                commitContent: () => Promise.resolve<Answer>('completed'),
                commitStore: () => Promise.resolve(textAsset('stored')),
                claim,
              },
            })}
          />
        </WithDrawer>
      </WithTexts>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource Notes' }));
    const editor = await screen.findByRole('textbox', { name: 'Markdown source of Notes' });
    expect(editor).toBeVisible();
    expect(store.edits()[0]).toMatchObject({ name: 'Notes', shortTitle: 'Notes…' });
    expect(claim).toHaveBeenCalledTimes(1);
    expect(claim).toHaveBeenCalledWith(expect.any(Symbol), { editor: true });
  });

  it('keeps no band clear for a rail on the Stage, which draws none', async () => {
    render(
      <WithTexts>
        <PresentedPluginResource
          resourceId="notes"
          kind="markdown"
          title="Notes"
          content={{ url: textAsset('Text on the Stage.') }}
        />
      </WithTexts>,
    );
    await screen.findByText('Text on the Stage.');
    const header = screen.getByRole('heading', { name: 'Notes' }).parentElement;
    expect(header?.style.paddingTop).toBe('0px');
  });

  it('keeps a draft up while another drawing of its Resource would Close it', async () => {
    const commitMap = vi.fn();
    /**
     * Two drawings of one Resource on one Map, as two Space Resources showing
     * that Map draw it: one Map content, and one Claim between them.
     */
    function TwoDrawings() {
      const [open, setOpen] = useState(true);
      const [holder, setHolder] = useState<symbol | null>(null);
      const operations: PluginResourceProps['operations'] = {
        kind: 'markdown',
        commitContent: () => Promise.resolve<Answer>('completed'),
        commitStore: () => Promise.resolve(textAsset('stored')),
        commitMap: (next) => {
          commitMap(next);
          setOpen(markdownPlugin.mapContent.schema.parse(next).open);
          return Promise.resolve<Answer>('completed');
        },
        claim: (drawing): PluginHostClaim | undefined => {
          if (holder !== null && holder !== drawing) return undefined;
          setHolder(drawing);
          const end = () => setHolder(null);
          return {
            release: end,
            exclusively: () => Promise.resolve('busy'),
            unmount: end,
          };
        },
        claimHolder: (drawing) =>
          holder === null ? 'none' : holder === drawing ? 'this-drawing' : 'another-drawing',
      };
      // An Edit size the Map stores, so the edit begins at once (ADR 0178).
      const drawing = {
        state: 'selected',
        mapContent: { open },
        editSize: { width: 640, height: 360 },
        operations,
      } as const;
      const content = { url: textAsset('# Notes\n\nShared text.') };
      return (
        <>
          <PluginResource {...onTheMap({ ...drawing, content })} />
          <PluginResource {...onTheMap({ ...drawing, content })} />
        </>
      );
    }
    render(
      <WithTexts>
        <TwoDrawings />
      </WithTexts>,
    );
    const [first, second] = await screen.findAllByRole('article');
    if (first === undefined || second === undefined) throw new Error('Two drawings were drawn.');
    expect(within(second).getByRole('button', { name: 'Close Resource Notes' })).toBeEnabled();
    fireEvent.click(await within(first).findByRole('button', { name: 'Edit Resource Notes' }));
    const editing = () => first.querySelector('[data-editing="true"]');
    expect(editing()).not.toBeNull();
    // The drawing being written in keeps its active face; the other does not.
    expect(first).toHaveAttribute('data-content-editing', 'true');
    expect(second).toHaveAttribute('data-content-editing', 'false');
    // The other drawing offers nothing that could Close the Resource under the draft.
    expect(within(second).queryByRole('button', { name: 'Close Resource Notes' })).toBeNull();
    await act(() => Promise.resolve());
    expect(commitMap).not.toHaveBeenCalled();
    expect(editing()).not.toBeNull();
  });
});
