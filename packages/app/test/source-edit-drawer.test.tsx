import { act, render, screen, within } from '@testing-library/react';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { createSourceEditorDrawerStore } from '@project/ui';
import type { SourceEditorProps } from '@project/resource-api/view';
import { SourceEditDrawer } from '../src/components/SourceEditDrawer';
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
function drawn(props: SourceEditorProps) {
  const store = createSourceEditorDrawerStore();
  const canvas = document.createElement('div');
  document.body.append(canvas);
  const source = Symbol('edit');
  const publish = (next: SourceEditorProps) =>
    act(() => {
      store.publish(source, { name: 'Notes', returnFocus: () => undefined, editor: next });
    });
  render(<SourceEditDrawer store={store} container={canvas} inset={{}} />);
  publish(props);
  return { publish };
}

describe('the application’s Editor Drawer', () => {
  it('shows a refused Save above Save, keeping the draft', async () => {
    drawn(editor({ refusal: 'Notes changed elsewhere.' }));

    const drawer = screen.getByRole('region', { name: 'Editing Notes' });
    expect(within(drawer).getByRole('alert')).toHaveTextContent('Notes changed elsewhere.');
    expect(
      await within(drawer).findByRole('textbox', { name: 'Markdown source of Notes' }),
    ).toHaveTextContent('A draft');
    expect(within(drawer).getByRole('button', { name: 'Save Resource Notes' })).toBeEnabled();
  });

  it('draws Save unavailable while a Save runs, or where the surface offers none', () => {
    const { publish } = drawn(editor({ saving: true }));
    const save = () => screen.getByRole('button', { name: 'Save Resource Notes' });
    expect(save()).toBeDisabled();
    expect(save()).toHaveAttribute('aria-keyshortcuts', 'Meta+Enter Control+Enter');
    publish(editor());
    expect(save()).toBeEnabled();
    publish(editor({ onSave: undefined }));
    expect(save()).toBeDisabled();
  });
});
