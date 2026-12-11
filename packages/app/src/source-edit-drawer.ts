import type { CSSProperties } from 'react';
import { graphPaint, type DrawerSourceEdit } from '@project/ui';
import { bindingOf, EDITOR_DRAWER_KEYS, pressesBinding } from './key-bindings';

/**
 * What the application's Editor Drawer decides about the source edits it
 * draws, with no React (ADR 0184): which one is selected, what its region is
 * named, what closing one does, and whose Resource takes the focus back when
 * edits end. `components/SourceEditDrawer.tsx` applies what these answer.
 */

/** The key that closes the edit on a focused tab (ADR 0193, UI-7). */
export const CLOSE_EDIT = bindingOf('editorDrawer.closeEdit');

/** The key that Saves the selected edit, answered in its source editor (UI-7). */
export const SAVE_EDIT = EDITOR_DRAWER_KEYS.save;

/**
 * The edit the drawer shows: the one that holds the Claim. One edit runs at a
 * time until ADR 0193's parked edits are built (#723), so it is the last one
 * published.
 */
export const selectedEdit = (edits: readonly DrawerSourceEdit[]): DrawerSourceEdit | undefined =>
  edits.at(-1);

/**
 * The name the drawer's region carries: the selected edit's Resource, and,
 * while the last edit ends and the drawer goes, the name it last carried.
 */
export const regionName = (selected: DrawerSourceEdit | undefined, last: string): string =>
  selected === undefined ? last : `Editing ${selected.name}`;

/** What an edit's tab and editor frame are painted with: its Graph's colour, read as `--tab-mark`. */
export type EditPaint = CSSProperties & {
  readonly '--tab-mark'?: string;
  readonly '--markdown-source-focus-outline'?: string;
};

/**
 * The colour an edit's tab and editor frame are drawn in: its Resource's
 * Graph's, so the frame says which Resource the caret is in (ADR 0193).
 */
export const paintedIn = (color: string | undefined): EditPaint =>
  color === undefined
    ? {}
    : {
        '--tab-mark': graphPaint(color),
        '--markdown-source-focus-outline': `2px solid ${graphPaint(color)}`,
      };

/**
 * Whether closing `edit` ends it now: not while its Save runs, when its
 * Cancel waits for the Save (UI-55), nor where it offers no Cancel.
 */
export const endsOnClose = (edit: DrawerSourceEdit | undefined): edit is DrawerSourceEdit =>
  edit !== undefined && edit.editor.saving !== true && edit.editor.onCancel !== undefined;

/**
 * End `edit` as `drawerEdits` holds it now, not as it was when a question about it
 * opened: where closing ends it, call `ending` and then its Cancel; where a
 * Save started meanwhile, or it has gone, do nothing.
 */
export const endDrawerEdit = (
  drawerEdits: readonly DrawerSourceEdit[],
  edit: DrawerSourceEdit,
  ending: () => void,
): void => {
  const now = drawerEdits.find(({ id }) => id === edit.id);
  if (!endsOnClose(now)) return;
  ending();
  now.editor.onCancel?.();
};

/**
 * Close an edit from its tab: nothing while its Save runs, end it at once
 * where its draft is unchanged, and `ask` first where it has changed (ADR 0193).
 */
export const closeEdit = (
  edit: DrawerSourceEdit,
  ask: (edit: DrawerSourceEdit) => void,
  end: (edit: DrawerSourceEdit) => void,
): void => {
  if (edit.editor.saving === true) return;
  if (edit.editor.changed === true) ask(edit);
  else end(edit);
};

/** Run `close` for the press that closes an edit on its focused tab, and for no other. */
export const answerTabKey = (event: KeyboardEvent, close: () => void): void => {
  if (!pressesBinding(CLOSE_EDIT, event)) return;
  event.preventDefault();
  close();
};

/** End the edit an open question asked about, where one did. */
export const discardAsked = (
  asking: DrawerSourceEdit | null,
  end: (edit: DrawerSourceEdit) => void,
): void => {
  if (asking !== null) end(asking);
};

/** The edit still asked about once the question's dialog opens or closes. */
export const askedWhile = (
  asking: DrawerSourceEdit | null,
  open: boolean,
): DrawerSourceEdit | null => (open ? asking : null);

/**
 * The edits drawn before and no longer drawn whose Resource takes the focus
 * back: every one where the drawer ended it from a tab, or the focus was in
 * the drawer or nowhere when it ended, as after Save or `Mod-Enter` (ADR
 * 0192); none where the author has put the focus somewhere else.
 */
export const focusReturns = (
  before: readonly DrawerSourceEdit[],
  now: readonly DrawerSourceEdit[],
  endedFromTab: boolean,
  focused: Element | null,
): readonly DrawerSourceEdit[] => {
  const remaining = new Set(now.map(({ id }) => id));
  const ended = before.filter(({ id }) => !remaining.has(id));
  const back =
    endedFromTab ||
    focused === null ||
    focused === focused.ownerDocument.body ||
    focused.closest('[data-slot="drawer-popup"]') !== null;
  return back ? ended : [];
};

/** Save at the drawer's foot, for the selected edit: unavailable while a Save runs, or none is offered. */
export interface SaveCommand {
  readonly label: string;
  readonly disabled: boolean;
  readonly run: () => void;
}

const NOTHING = (): void => undefined;

/** The selected edit's Save, as the drawer's foot draws it; named for the last edit while it goes. */
export const saveCommand = (
  selected: DrawerSourceEdit | undefined,
  region: string,
): SaveCommand => {
  const save = selected?.editor.onSave;
  return {
    label: `Save Resource ${selected?.name ?? region.replace(/^Editing /u, '')}`,
    disabled: save === undefined || selected?.editor.saving === true,
    run: save ?? NOTHING,
  };
};
