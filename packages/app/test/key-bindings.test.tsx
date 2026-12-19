import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EditorPaneSourceEditor } from '@project/ui';
import {
  CANVAS_KEYS,
  EDITOR_PANE_KEYS,
  FULL_VIEW_KEYS,
  HELP_KEYS,
  keyBelongsElsewhere,
  PRESENTING_KEYS,
  pressesBinding,
  type KeyBinding,
} from '../src/key-bindings';

const ALL_BINDINGS: readonly (readonly [string, KeyBinding])[] = [
  ...Object.entries(CANVAS_KEYS),
  ...Object.entries(FULL_VIEW_KEYS),
  ...Object.entries(PRESENTING_KEYS),
  ...Object.entries(EDITOR_PANE_KEYS),
];

const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, ...init });
  let seen: KeyboardEvent | undefined;
  const listener = (each: Event) => {
    if (each instanceof KeyboardEvent) seen = each;
  };
  window.addEventListener('keydown', listener);
  target.dispatchEvent(event);
  window.removeEventListener('keydown', listener);
  if (seen === undefined) throw new Error('the press never reached the window');
  return seen;
};

const mounted = (html: string): Element => {
  document.body.innerHTML = html;
  const focused = document.querySelector('[data-target]');
  if (focused === null) throw new Error('the fixture names no target');
  return focused;
};

describe('the binding table', () => {
  it.each(ALL_BINDINGS)('answers a single press of each key for %s', (_name, binding) => {
    const shiftKey = binding.press === 'shift';
    const metaKey = binding.press === 'mod';
    for (const key of binding.keys) {
      expect(pressesBinding(binding, press(key, { shiftKey, metaKey }))).toBe(true);
    }
  });

  it('answers a letter in either case, so Caps Lock is not a modifier', () => {
    expect(pressesBinding(CANVAS_KEYS.addResource, press('C'))).toBe(true);
  });

  it.each(['ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'repeat'] as const)(
    'leaves a plain binding alone under %s',
    (flag) => {
      for (const [, binding] of ALL_BINDINGS.filter(([, each]) => each.press === 'plain')) {
        expect(pressesBinding(binding, press(binding.keys[0] ?? '', { [flag]: true }))).toBe(false);
      }
    },
  );

  it('tells a Shift binding from the plain one on the same key', () => {
    expect(pressesBinding(CANVAS_KEYS.nudge, press('ArrowRight', { shiftKey: true }))).toBe(true);
    expect(pressesBinding(CANVAS_KEYS.nudge, press('ArrowRight'))).toBe(false);
    expect(pressesBinding(CANVAS_KEYS.navigateRight, press('ArrowRight', { shiftKey: true }))).toBe(
      false,
    );
    expect(
      pressesBinding(CANVAS_KEYS.nudge, press('ArrowRight', { shiftKey: true, ctrlKey: true })),
    ).toBe(false);
  });

  it('takes a held or shifted press for a binding that accepts any', () => {
    expect(pressesBinding(PRESENTING_KEYS.advance, press('ArrowRight', { repeat: true }))).toBe(
      true,
    );
    expect(
      pressesBinding(PRESENTING_KEYS.exitPresenting, press('Escape', { shiftKey: true })),
    ).toBe(true);
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'] as const)(
    'leaves every binding but a Command or Control one alone under %s, so Alt+Left stays Back',
    (flag) => {
      for (const [, binding] of ALL_BINDINGS.filter(([, each]) => each.press !== 'mod')) {
        expect(pressesBinding(binding, press(binding.keys[0] ?? '', { [flag]: true }))).toBe(false);
      }
    },
  );

  it('saves from the source editor on exactly the presses the Save binding declares', () => {
    const onSave = vi.fn();
    const { container } = render(
      <EditorPaneSourceEditor
        value="Body"
        onValueChange={() => undefined}
        ariaLabel="Markdown source of Notes"
        onSave={onSave}
      />,
    );
    const editor = container.querySelector('.markdown-resource-body--editing');
    if (editor === null) throw new Error('The source editor was not drawn.');
    const presses: readonly KeyboardEventInit[] = [
      { key: 'Enter', metaKey: true },
      { key: 'Enter', ctrlKey: true },
      { key: 'Enter', metaKey: true, shiftKey: true },
      { key: 'Enter' },
      { key: 'Enter', shiftKey: true },
      { key: 'Delete', metaKey: true },
    ];
    for (const init of presses) {
      onSave.mockClear();
      fireEvent.keyDown(editor, init);
      const declared = pressesBinding(EDITOR_PANE_KEYS.save, new KeyboardEvent('keydown', init));
      expect([init, onSave.mock.calls.length]).toEqual([init, declared ? 1 : 0]);
    }
  });

  it('takes a character typed with AltGr, which a browser reports as Ctrl and Alt', () => {
    const altGraph = { ctrlKey: true, altKey: true, modifierAltGraph: true };
    expect(pressesBinding(HELP_KEYS.showShortcuts, press('?', altGraph))).toBe(true);
    expect(
      pressesBinding(HELP_KEYS.showShortcuts, press('?', { ctrlKey: true, altKey: true })),
    ).toBe(false);
  });

  it('announces a non-empty shortcut and description for every binding', () => {
    for (const [, binding] of ALL_BINDINGS) {
      expect(binding.ariaKeyShortcuts).not.toBe('');
      expect(binding.description).not.toBe('');
    }
  });
});

describe('where a press belongs elsewhere', () => {
  it.each([
    ['a text field', '<input data-target />'],
    ['a search field', '<input type="search" data-target />'],
    ['a number field', '<input type="number" data-target />'],
    ['a field with an empty type, which is text', '<input type="" data-target />'],
    ['a field with an unknown type, which is text', '<input type="hue" data-target />'],
    [
      'a Select trigger, which types ahead',
      '<button role="combobox" data-target><span>Kind</span></button>',
    ],
    ['a select', '<select data-target><option>x</option></select>'],
    ['an editable region named by an empty value', '<p contenteditable="" data-target>x</p>'],
    ['a plain-text editable region', '<p contenteditable="plaintext-only" data-target>x</p>'],
    [
      'a popover, which is a dialog',
      '<div role="dialog" class="nokey"><button data-target>x</button></div>',
    ],
    ['a text area', '<textarea data-target></textarea>'],
    ['an editable region', '<div contenteditable="true"><p data-target>x</p></div>'],
    ['a menu', '<div role="menu"><div role="menuitem" data-target>x</div></div>'],
    ['a listbox', '<div role="listbox"><div role="option" data-target>x</div></div>'],
    ['a dialog', '<div role="dialog"><button data-target>x</button></div>'],
    ['an alert dialog', '<div role="alertdialog"><span data-target>x</span></div>'],
  ])('keeps every key inside %s', (_name, html) => {
    const target = mounted(html);
    expect(keyBelongsElsewhere(press('c', {}, target))).toBe(true);
    expect(keyBelongsElsewhere(press('ArrowRight', {}, target))).toBe(true);
  });

  it('leaves a focused button its own Space and Enter and nothing else', () => {
    const target = mounted('<button data-target><span>Present</span></button>');
    expect(keyBelongsElsewhere(press(' ', {}, target))).toBe(true);
    expect(keyBelongsElsewhere(press('Enter', {}, target))).toBe(true);
    expect(keyBelongsElsewhere(press('c', {}, target))).toBe(false);
    expect(keyBelongsElsewhere(press('ArrowRight', {}, target))).toBe(false);
  });

  it.each([
    ['a checkbox', '<input type="checkbox" data-target />'],
    ['a radio', '<input type="radio" data-target />'],
    ['a submit input', '<input type="submit" data-target />'],
  ])('leaves %s its own Space and Enter and nothing else', (_name, html) => {
    const target = mounted(html);
    expect(keyBelongsElsewhere(press(' ', {}, target))).toBe(true);
    expect(keyBelongsElsewhere(press('c', {}, target))).toBe(false);
    expect(keyBelongsElsewhere(press('Escape', {}, target))).toBe(false);
  });

  it.each([
    ['a range', '<input type="range" data-target />'],
    ['a slider', '<div role="slider" tabindex="0" data-target></div>'],
    ['a spin button', '<div role="spinbutton" tabindex="0" data-target></div>'],
  ])(
    'leaves %s the keys that move its value, and its letters to the application',
    (_name, html) => {
      const target = mounted(html);
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'PageDown'])
        expect(keyBelongsElsewhere(press(key, {}, target))).toBe(true);
      expect(keyBelongsElsewhere(press('c', {}, target))).toBe(false);
      expect(keyBelongsElsewhere(press('Escape', {}, target))).toBe(false);
    },
  );

  it('answers a key inside the Command Dock, which is marked for React Flow alone', () => {
    const target = mounted('<div class="nokey"><button data-target>Present</button></div>');
    expect(keyBelongsElsewhere(press('c', {}, target))).toBe(false);
  });

  it('keeps every key in an editable region switched on, not one switched off', () => {
    const target = mounted('<div contenteditable="false"><span data-target>x</span></div>');
    expect(keyBelongsElsewhere(press('c', {}, target))).toBe(false);
  });

  it('defers Space to a composed control through its nearest interactive ancestor', () => {
    const target = mounted('<div role="button"><span data-target>x</span></div>');
    expect(keyBelongsElsewhere(press(' ', {}, target))).toBe(true);
  });

  it('leaves a press on the page itself to the application', () => {
    document.body.innerHTML = '';
    expect(keyBelongsElsewhere(press(' '))).toBe(false);
    expect(keyBelongsElsewhere(press('c'))).toBe(false);
  });
});
