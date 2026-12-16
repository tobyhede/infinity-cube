import { expect, it, vi } from 'vitest';
import { EMPTY_ASSET } from '@project/resource-api/domain';
import { createSourceEditorDrawerStore } from '../src/source-editor-drawer';

it('selects and saves only the visible edit when an independent tab shares the drawer with a drawing', () => {
  const drawer = createSourceEditorDrawerStore();
  const commit = vi.fn().mockResolvedValue(EMPTY_ASSET);
  const saveDrawing = vi.fn();
  const tab = { name: 'Note', shortTitle: 'Note', returnFocus: vi.fn() };
  drawer.openTab(
    tab,
    {
      text: '',
      url: EMPTY_ASSET,
      mediaType: 'text/plain',
      ariaLabel: 'Note',
      opensOnSave: false,
    },
    commit,
  );
  const note = drawer.edits()[0];
  const source = Symbol('drawing');
  const drawing = {
    ...tab,
    name: 'Drawing',
    selected: true,
    select: vi.fn(),
    editor: {
      value: '',
      onValueChange: vi.fn(),
      ariaLabel: 'Drawing',
      autoFocus: true,
      onSave: saveDrawing,
    },
  };
  drawer.publish(source, drawing);
  const selected = () =>
    drawer
      .edits()
      .filter((edit) => edit.selected)
      .map((edit) => edit.name);
  expect(selected()).toEqual(['Drawing']);
  expect(drawer.edits()[0]?.editor.autoFocus).toBe(false);
  note?.editor.onSave?.();
  expect(commit).not.toHaveBeenCalled();

  const previouslyVisible = drawer.edits()[1];
  note?.select();
  drawer.publish(source, { ...drawing, editor: { ...drawing.editor, value: 'new text' } });
  expect(selected()).toEqual(['Note']);
  previouslyVisible?.editor.onSave?.();
  expect(saveDrawing).not.toHaveBeenCalled();
  previouslyVisible?.select();
  expect(selected()).toEqual(['Drawing']);
  drawer.withdraw(source);
  expect(selected()).toEqual(['Note']);
  drawer.edits()[0]?.editor.onSave?.();
  expect(commit).toHaveBeenCalledOnce();
});

it('refreshes the title and accessible name without resetting the draft', () => {
  const drawer = createSourceEditorDrawerStore();
  drawer.openTab(
    { name: 'Note', shortTitle: 'Note', resourceId: 'r', returnFocus: vi.fn() },
    {
      text: '',
      url: EMPTY_ASSET,
      mediaType: 'text/plain',
      ariaLabel: 'Source of Note',
      labelForName: (name: string) => `Source of ${name}`,
      opensOnSave: false,
    },
    vi.fn(),
  );
  drawer.edits()[0]?.editor.onValueChange('draft');
  drawer.edits()[0]?.rename?.('Revised', 'Revised');
  expect(drawer.edits()[0]).toMatchObject({
    name: 'Revised',
    shortTitle: 'Revised',
    editor: { ariaLabel: 'Source of Revised', value: 'draft', changed: true },
  });
});
