import { resourceKindName, type KeyboardShortcutSection, type KeyShortcut } from '@project/ui';
import { ADD_KIND } from './add-kind';
import {
  bindingOf,
  CANVAS_KEYS,
  EDITOR_DRAWER_KEYS,
  FULL_VIEW_KEYS,
  type KeyBinding,
} from './key-bindings';

/** How a reader is shown each key `aria-keyshortcuts` names that is not shown as itself. */
const KEY_NAMES: ReadonlyMap<string, string> = new Map([
  ['ArrowLeft', '←'],
  ['ArrowRight', '→'],
  ['ArrowUp', '↑'],
  ['ArrowDown', '↓'],
  ['PageDown', 'PgDn'],
  ['PageUp', 'PgUp'],
  ['Escape', 'Esc'],
  ['Meta', '⌘'],
  ['Control', 'Ctrl'],
]);

/**
 * Presses that hold the same modifiers, shown once with their keys together:
 * Shift and the four arrows, rather than Shift four times.
 */
const withSharedModifiers = (
  presses: readonly (readonly string[])[],
): readonly (readonly string[])[] => {
  const [first, ...rest] = presses;
  if (first === undefined || rest.length === 0 || first.length < 2) return presses;
  const modifiers = first.slice(0, -1);
  const shared = (press: readonly string[]) =>
    press.length === first.length && modifiers.every((key, index) => press[index] === key);
  if (!rest.every(shared)) return presses;
  return [[...modifiers, presses.map((press) => press.at(-1) ?? '').join(' ')]];
};

/** A binding as its control announces it and a reader is shown it. */
export function shortcutOf(binding: KeyBinding): KeyShortcut {
  return {
    aria: binding.ariaKeyShortcuts,
    presses: withSharedModifiers(
      binding.ariaKeyShortcuts
        .split(' ')
        .map((press) => press.split('+').map((key) => KEY_NAMES.get(key) ?? key)),
    ),
  };
}

/** What C does, naming the kind it creates: `Create an Image Resource`. */
export const createKindDescription = (kindName: string): string =>
  `Create ${/^[aeiou]/iu.test(kindName) ? 'an' : 'a'} ${kindName}`;

/**
 * The sentence a row shows. C names the kind it creates, which the build's
 * plugin order decides, so the Dock's Create and the sheet cannot disagree.
 */
const descriptionOf = (binding: KeyBinding): string =>
  binding === CANVAS_KEYS.addResource
    ? createKindDescription(resourceKindName(ADD_KIND))
    : binding.description;

const sectionOf = (title: string, bindings: readonly KeyBinding[]): KeyboardShortcutSection => ({
  title,
  shortcuts: bindings.map((binding) => ({
    description: descriptionOf(binding),
    shortcut: shortcutOf(binding),
  })),
});

// A command's key is read by its id, as the dispatcher and the rail read it;
// a key no command answers has only its binding. Open and Open and expand are
// not listed: a plugin keeps every kind's Open (ADR 0142), so Enter and
// Shift+Enter open no Resource on the canvas.
const CANVAS_ROWS: readonly KeyBinding[] = [
  bindingOf('canvas.addResource'),
  bindingOf('canvas.showFullView'),
  bindingOf('canvas.renameResource'),
  CANVAS_KEYS.navigateLeft,
  CANVAS_KEYS.navigateRight,
  CANVAS_KEYS.navigateUp,
  CANVAS_KEYS.navigateDown,
  CANVAS_KEYS.nudge,
  bindingOf('canvas.presentFromHere'),
  CANVAS_KEYS.unselectResource,
  bindingOf('canvas.removeSelection'),
  bindingOf('help.showShortcuts'),
];

// The Editor Drawer's keys: its Save, answered in the source editor, and its
// close, answered on a focused tab (ADR 0193).
const EDITOR_DRAWER_ROWS: readonly KeyBinding[] = [
  EDITOR_DRAWER_KEYS.save,
  bindingOf('editorDrawer.closeEdit'),
];

const PRESENTING_ROWS: readonly KeyBinding[] = [
  bindingOf('presenting.advance'),
  bindingOf('presenting.retreat'),
  bindingOf('presenting.returnToStart'),
  bindingOf('presenting.previousBranch'),
  bindingOf('presenting.nextBranch'),
  bindingOf('presenting.exitPresenting'),
  bindingOf('presenting.openNotes'),
  bindingOf('presenting.toggleNotes'),
  bindingOf('help.showShortcuts'),
];

/** What the sheet says it lists, in each mode. */
export const SHORTCUT_SHEET_DESCRIPTIONS = {
  authoring: 'The keys the canvas and Full View answer.',
  editing: 'The keys the canvas, Full View and the Editor Drawer answer.',
  presenting: 'The keys answered while presenting.',
} as const;

/** The mode the reader is in: authoring, authoring with a source edit open, or presenting. */
export type ShortcutSheetMode = keyof typeof SHORTCUT_SHEET_DESCRIPTIONS;

export const shortcutSheetMode = (presenting: boolean, editing: boolean): ShortcutSheetMode =>
  presenting ? 'presenting' : editing ? 'editing' : 'authoring';

/**
 * The sheet's sections for the mode the reader is in. A command's key is read
 * by its id, so the sheet shows the key the dispatcher answers; the tests hold
 * each section to every binding of its tables, in their order. The Editor
 * Drawer's keys are listed only while an edit is open in it.
 */
export function shortcutSections(mode: ShortcutSheetMode): readonly KeyboardShortcutSection[] {
  if (mode === 'presenting') return [sectionOf('While presenting', PRESENTING_ROWS)];
  const authoring = [
    sectionOf('On the canvas', CANVAS_ROWS),
    sectionOf('In Full View', Object.values(FULL_VIEW_KEYS)),
  ];
  return mode === 'editing'
    ? [...authoring, sectionOf('In the Editor Drawer', EDITOR_DRAWER_ROWS)]
    : authoring;
}
