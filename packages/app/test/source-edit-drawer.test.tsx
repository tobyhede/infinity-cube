import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { createSourceEditorDrawerStore, type DrawerSourceEdit } from '@project/ui';
import type { SourceEditorProps } from '@project/resource-api/view';
import { SourceEditDrawer } from '../src/components/SourceEditDrawer';
import { createKeyDispatcher, KeyDispatcherContext } from '../src/key-dispatcher';
import {
  drawnSelection,
  endDrawerEdit,
  resumeEditCommands,
  saveCommand,
  selectedEdit,
  selectTab,
  tabValue,
} from '../src/source-edit-drawer';
import { createPluginGate } from '../src/plugin-host/plugin-gate';
import { useResumeEditCommands } from '../src/use-selected-source-edit';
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
function inDrawer(props: SourceEditorProps, shortTitle = 'Notes', within?: string) {
  const store = createSourceEditorDrawerStore();
  const canvas = document.createElement('div');
  document.body.append(canvas);
  const source = Symbol('edit');
  const returnFocus = vi.fn();
  const publish = (next: SourceEditorProps) =>
    act(() => {
      store.publish(source, {
        name: 'Notes',
        shortTitle,
        kind: 'markdown',
        within,
        returnFocus,
        selected: true,
        select: () => undefined,
        editor: next,
      });
    });
  const withdraw = () =>
    act(() => {
      store.withdraw(source);
    });
  const dispatcher = createKeyDispatcher(window);
  render(
    <KeyDispatcherContext.Provider value={dispatcher}>
      <SourceEditDrawer store={store} container={canvas} inset={{}} />
    </KeyDispatcherContext.Provider>,
  );
  publish(props);
  return { publish, withdraw, returnFocus, dispatcher };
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
    expect(within(drawer).getByRole('button', { name: 'Save Resource Notes' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('preserves focus for a pointer Save from the editor and accepts focus from outside', async () => {
    inDrawer(editor());
    const field = await screen.findByRole('textbox', { name: 'Markdown source of Notes' });
    const save = screen.getByRole('button', { name: 'Save Resource Notes' });
    act(() => field.focus());
    expect(fireEvent.mouseDown(save)).toBe(false);
    act(() => field.blur());
    expect(fireEvent.mouseDown(save)).toBe(true);
  });

  it('draws Save unavailable while a Save runs, or where the surface offers none', () => {
    const onSave = vi.fn();
    const { publish } = inDrawer(editor({ saving: true, onSave }));
    const save = () => screen.getByRole('button', { name: 'Save Resource Notes' });
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(save()).toBeEnabled();
    expect(save()).toHaveAttribute('aria-keyshortcuts', 'Meta+Enter Control+Enter');
    fireEvent.click(save());
    expect(onSave).not.toHaveBeenCalled();
    publish(editor());
    expect(save()).not.toHaveAttribute('aria-disabled', 'true');
    publish(editor({ onSave: undefined }));
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(save()).toBeEnabled();
  });

  it('quotes the short Title in the discard question while the tab uses the name', () => {
    inDrawer(editor(), 'Notes…');
    pressDelete();
    expect(
      screen.getByRole('alertdialog', { name: 'Discard your changes to Notes…?' }),
    ).toBeVisible();
  });

  it('draws the Resource’s kind glyph on its tab, beside its name and out of the tab’s name', () => {
    inDrawer(editor({ changed: false }), 'Notes', 'Elsewhere');
    // The slash is a mark too, so the tab is named by the two names alone.
    const tab = screen.getByRole('tab', { name: 'Elsewhere Notes' });
    // The glyph names nothing: the Editor Drawer design story › Nested (PR 722) draws it as a mark.
    const glyph = tab.querySelector('[data-resource-kind="markdown"]');
    expect(glyph).toHaveAttribute('aria-hidden', 'true');
  });

  it('shortens both names alike in the discard question, and names both by their first line on the tab and its close control', () => {
    inDrawer(editor(), 'Notes…', 'Architecture\nv2');
    expect(screen.getByRole('tab', { name: 'Architecture Notes unsaved' })).toBeVisible();
    fireEvent.click(screen.getByLabelText('Close Architecture / Notes'));
    expect(
      screen.getByRole('alertdialog', { name: 'Discard your changes to Architecture… / Notes…?' }),
    ).toBeVisible();
  });

  it('names the Space Resource a drawn Resource is under on its close control and in the discard question', () => {
    inDrawer(editor(), 'Notes', 'Elsewhere');
    const close = screen.getByLabelText('Close Elsewhere / Notes');
    fireEvent.click(close);
    expect(
      screen.getByRole('alertdialog', { name: 'Discard your changes to Elsewhere / Notes?' }),
    ).toBeVisible();
  });

  it('drops a discard question when its edit is withdrawn', () => {
    const { withdraw } = inDrawer(editor());
    pressDelete();
    expect(screen.getByRole('alertdialog')).toBeVisible();
    withdraw();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('leaves Delete unanswered when the Space is covered', () => {
    const { dispatcher } = inDrawer(editor());
    dispatcher.cover('off-screen');
    pressDelete();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('names Save before any Resource has been edited', () => {
    expect(saveCommand(undefined, '').label).toBe('Save Resource');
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
    shortTitle: 'Notes',
    returnFocus: () => undefined,
    selected: true,
    select: () => undefined,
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

describe('the selected tab while surfaces say who holds the Claim (ADR 0193)', () => {
  const edit = (id: string, selected: boolean): DrawerSourceEdit => ({
    id,
    name: id,
    shortTitle: id,
    returnFocus: () => undefined,
    selected,
    select: () => undefined,
    editor: editor(),
  });
  const [a, b, c] = [edit('a', false), edit('b', false), edit('c', false)];
  const selectedA = edit('a', true);
  const selectedB = edit('b', true);

  it.each([
    { case: 'one edit says it holds the Claim', edits: [a, selectedB, c], was: 'a', id: 'b' },
    {
      case: 'the newly selected edit has said so before the parked one has',
      edits: [selectedA, selectedB, c],
      was: 'a',
      id: 'b',
    },
    { case: 'the selected edit has not yet said it parked', edits: [a, b, c], was: 'b', id: 'b' },
    { case: 'the first of three ended and none has said so', edits: [b, c], was: 'a', id: 'b' },
    { case: 'the last of three ended and none has said so', edits: [a, b], was: 'c', id: 'b' },
    { case: 'nothing was selected before', edits: [a, b], was: null, id: 'b' },
  ])('is the edit the gate chose where $case', ({ edits, was, id }) => {
    const before = [a, b, c];
    expect(selectedEdit(edits, { edits: before, id: was })?.id).toBe(id);
  });

  it.each([
    { case: "a parked edit's id", value: 'b', selects: 1 },
    { case: "the selected edit's id", value: 'a', selects: 0 },
    { case: 'no tab', value: null, selects: 0 },
    { case: 'a value that is not an id', value: 7, selects: 0 },
  ])('selects an edit only for $case', ({ value, selects }) => {
    const select = vi.fn();
    selectTab(
      [
        { ...selectedA, select },
        { ...b, select },
      ],
      tabValue.parse(value),
    );
    expect(select).toHaveBeenCalledTimes(selects);
  });

  it('keeps the edit it drew while two edits both say they hold the Claim', () => {
    const edits = [selectedA, selectedB, c];
    const first = drawnSelection({ edits: [a, b, c], id: 'a' }, edits, selectedB);
    expect(selectedEdit(edits, first)?.id).toBe('b');
  });
});

describe('returning to a Resource’s open edit', () => {
  const store = () => {
    const drawer = createSourceEditorDrawerStore();
    const a = Symbol('A');
    const selectA = vi.fn();
    const returnFocus = vi.fn();
    const publishA = (value: string, resourceId = 'resource-a') =>
      drawer.publish(a, {
        name: 'A',
        shortTitle: 'A',
        resourceId,
        editor: editor({ value }),
        returnFocus,
        select: selectA,
        selected: true,
      });
    publishA('draft');
    return { a, drawer, publishA, selectA };
  };
  const gate = createPluginGate();

  it('keeps the resume map and rail command while the draft changes', () => {
    const { drawer, publishA } = store();
    const { result } = renderHook(() => useResumeEditCommands(drawer, gate, null));
    const before = result.current;
    expect(before.has('resource-a')).toBe(true);
    act(() => publishA('more draft'));
    expect(result.current.get('resource-a')).toBe(before.get('resource-a'));
    expect(result.current).toBe(before);
  });

  it('expires a withdrawn edit’s command even after the same Resource reopens', () => {
    const { a, drawer, publishA, selectA } = store();
    const { result } = renderHook(() => useResumeEditCommands(drawer, gate, null));
    const first = result.current.get('resource-a');
    act(() => drawer.withdraw(a));
    expect(result.current.has('resource-a')).toBe(false);
    act(() => publishA('reopened'));
    const reopened = result.current.get('resource-a');
    expect(reopened).toBeDefined();
    expect(reopened).not.toBe(first);
    first?.();
    expect(selectA).not.toHaveBeenCalled();

    result.current.get('resource-a')?.();
    expect(selectA).toHaveBeenCalledOnce();
  });

  it('drops an old resume command when the same surface starts publishing a different Resource', () => {
    const { drawer, publishA, selectA } = store();
    const { result } = renderHook(() => useResumeEditCommands(drawer, gate, null));
    const previous = result.current.get('resource-a');
    expect(previous).toBeDefined();
    act(() => publishA('another draft', 'resource-c'));
    expect(result.current.has('resource-a')).toBe(false);
    previous?.();
    expect(selectA).not.toHaveBeenCalled();
    result.current.get('resource-c')?.();
    expect(selectA).toHaveBeenCalledOnce();
  });

  it('selects the requested edit when another tab is drawn selected during handover', () => {
    const { drawer, selectA } = store();
    const b = Symbol('B');
    drawer.publish(b, {
      name: 'B',
      shortTitle: 'B',
      resourceId: 'resource-b',
      editor: editor(),
      returnFocus: () => undefined,
      select: () => undefined,
      selected: true,
    });
    const { container } = render(
      <>
        <button role="tab" data-edit-id={drawer.edits().at(-1)?.id} aria-selected="true">
          B
        </button>
        <div role="tabpanel">
          <textarea role="textbox" aria-label="B source" />
        </div>
      </>,
    );
    const commands = resumeEditCommands({
      targets: drawer.editTargets(),
      exclusive: false,
      store: drawer,
      gate,
      popup: container,
    });
    commands.get('resource-a')?.();
    expect(selectA).toHaveBeenCalledOnce();
    expect(within(container).getByRole('textbox')).not.toHaveFocus();
  });
});
