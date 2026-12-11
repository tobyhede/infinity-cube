import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { createSourceEditorDrawerStore, type DrawerSourceEdit } from '@project/ui';
import type { SourceEditorProps } from '@project/resource-api/view';
import { SourceEditDrawer } from '../src/components/SourceEditDrawer';
import { endDrawerEdit } from '../src/source-edit-drawer';
import { stubResizeObserver } from './resize-observer';

beforeAll(() => {
  stubResizeObserver();
});

afterAll(() => vi.unstubAllGlobals());

const editor = (overrides: Partial<SourceEditorProps> = {}): SourceEditorProps => ({
  value: 'A draft',
  onValueChange: () => undefined,
  ariaLabel: 'Markdown source of Notes',
  onSave: () => undefined,
  onCancel: () => undefined,
  name: 'Notes',
  changed: true,
  saving: false,
  refusal: null,
  ...overrides,
});

/** The drawer over a canvas, with one edit published as a surface publishes it. */
function inDrawer(props: SourceEditorProps) {
  const store = createSourceEditorDrawerStore();
  const canvas = document.createElement('div');
  document.body.append(canvas);
  const source = Symbol('edit');
  const returnFocus = vi.fn();
  const publish = (next: SourceEditorProps) =>
    act(() => {
      store.publish(source, { name: 'Notes', returnFocus, editor: next });
    });
  const withdraw = () =>
    act(() => {
      store.withdraw(source);
    });
  render(<SourceEditDrawer store={store} container={canvas} inset={{}} />);
  publish(props);
  return { publish, withdraw, returnFocus };
}

const pressDelete = () => {
  const tab = screen.getByRole('tab', { name: /Notes/u });
  act(() => {
    tab.focus();
  });
  fireEvent.keyDown(tab, { key: 'Delete' });
};

describe('the application’s Editor Drawer', () => {
  it('shows a refused Save above Save, keeping the draft', async () => {
    inDrawer(editor({ refusal: 'Notes changed elsewhere.' }));

    const drawer = screen.getByRole('region', { name: 'Editing Notes' });
    expect(within(drawer).getByRole('alert')).toHaveTextContent('Notes changed elsewhere.');
    expect(
      await within(drawer).findByRole('textbox', { name: 'Markdown source of Notes' }),
    ).toHaveTextContent('A draft');
    expect(within(drawer).getByRole('button', { name: 'Save Resource Notes' })).toBeEnabled();
  });

  it('draws Save unavailable while a Save runs, or where the surface offers none', () => {
    const { publish } = inDrawer(editor({ saving: true }));
    const save = () => screen.getByRole('button', { name: 'Save Resource Notes' });
    expect(save()).toBeDisabled();
    expect(save()).toHaveAttribute('aria-keyshortcuts', 'Meta+Enter Control+Enter');
    publish(editor());
    expect(save()).toBeEnabled();
    publish(editor({ onSave: undefined }));
    expect(save()).toBeDisabled();
  });

  it('closes nothing on Delete while a Save runs', () => {
    const onCancel = vi.fn();
    inDrawer(editor({ saving: true, onCancel }));

    pressDelete();

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('leaves the focus where the author put it once a Discard a Save outran has passed', () => {
    const onCancel = vi.fn();
    const { publish, withdraw, returnFocus } = inDrawer(editor({ onCancel }));
    pressDelete();
    const ask = screen.getByRole('alertdialog', { name: 'Discard your changes to Notes?' });
    // A Save starts while the question is open, so Cancel waits for it.
    publish(editor({ onCancel, saving: true }));
    fireEvent.click(within(ask).getByRole('button', { name: 'Discard' }));

    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    act(() => {
      elsewhere.focus();
    });
    // The Save lands and ends the edit.
    withdraw();

    expect(returnFocus).not.toHaveBeenCalled();
    expect(elsewhere).toHaveFocus();
  });
});

describe('ending an edit as it is drawn now', () => {
  const edit = (id: string, props: SourceEditorProps = editor()): DrawerSourceEdit => ({
    id,
    name: 'Notes',
    returnFocus: () => undefined,
    editor: props,
  });
  const withoutCancel = ({ onCancel: _onCancel, ...rest }: SourceEditorProps): SourceEditorProps =>
    rest;

  it.each([
    { case: 'is drawn with a Cancel', saving: false, offersCancel: true, drawnId: 'a', calls: 1 },
    { case: 'has a Save running', saving: true, offersCancel: true, drawnId: 'a', calls: 0 },
    { case: 'offers no Cancel', saving: false, offersCancel: false, drawnId: 'a', calls: 0 },
    { case: 'is no longer drawn', saving: false, offersCancel: true, drawnId: 'b', calls: 0 },
  ])('cancels it only where it $case', ({ saving, offersCancel, drawnId, calls }) => {
    const onCancel = vi.fn();
    const ending = vi.fn();
    const props = editor({ saving, onCancel });
    const current = edit(drawnId, offersCancel ? props : withoutCancel(props));

    endDrawerEdit([current], edit('a'), ending);

    expect(ending).toHaveBeenCalledTimes(calls);
    expect(onCancel).toHaveBeenCalledTimes(calls);
  });
});
