import type { CSSProperties } from 'react';
import { z } from 'zod';
import { shortTitle, titleName } from '@project/core';
import { graphPaint, type PaneSourceEdit } from '@project/ui';
import { bindingOf, EDITOR_PANE_KEYS } from './key-bindings';

/**
 * What the application's Editor Pane decides about the source edits it
 * draws, with no React (ADR 0184): which one is selected, what its region is
 * named, what closing one does, and whose Resource takes the focus back when
 * edits end. `components/SourceEditPane.tsx` applies what these answer.
 */

/** The key that closes the edit on a focused tab (ADR 0193, UI-7). */
export const CLOSE_EDIT = bindingOf('editorPane.closeEdit');

/** The key that Saves the selected edit, answered in its source editor (UI-7). */
export const SAVE_EDIT = EDITOR_PANE_KEYS.save;

/** The edits the pane drew last, and the id of the one it drew selected. */
export interface DrawnSelection {
  readonly edits: readonly PaneSourceEdit[];
  readonly id: string | null;
}

/**
 * The edit the pane shows: the one that holds the Claim (ADR 0193). Each
 * surface says whether its edit holds it in its own layout effect, so for a
 * render the edits can disagree. An edit newly saying it is selected, which
 * did not say so when last drawn, wins over the one drawn selected before,
 * which has not yet said it parked; with none
 * saying so, the one drawn selected stays, and where it ended, the edit
 * beside it as the gate chooses it (ED-84): the next one, or else the one
 * before. The cases are held by `packages/app/test/source-edit-pane.test.tsx`,
 * "is the edit the gate chose where %s".
 */
export const selectedEdit = (
  edits: readonly PaneSourceEdit[],
  was: DrawnSelection,
): PaneSourceEdit | undefined => {
  const saidBefore = (edit: PaneSourceEdit): boolean =>
    was.edits.some(({ id, selected }) => id === edit.id && selected);
  const newly = edits.find((edit) => edit.selected && edit.id !== was.id && !saidBefore(edit));
  if (newly !== undefined) return newly;
  const still = edits.find(({ id }) => id === was.id);
  if (still !== undefined) return still;
  const at = was.edits.findIndex(({ id }) => id === was.id);
  const open = (edit: PaneSourceEdit): PaneSourceEdit | undefined =>
    edits.find(({ id }) => id === edit.id);
  const beside =
    at < 0
      ? undefined
      : (was.edits.slice(at + 1).find(open) ?? was.edits.slice(0, at).reverse().find(open));
  return (beside === undefined ? undefined : open(beside)) ?? edits.at(-1);
};

/** What the pane drew this render: `was` itself where nothing it holds changed. */
export const drawnSelection = (
  was: DrawnSelection,
  edits: readonly PaneSourceEdit[],
  selected: PaneSourceEdit | undefined,
): DrawnSelection => {
  const id = selected?.id ?? null;
  return was.edits === edits && was.id === id ? was : { edits, id };
};

/**
 * The value Base UI hands back for the tab chosen, parsed at the boundary:
 * the edit's id, or `null` where it is not one, which names no edit.
 */
export const tabValue = z.string().nullable().catch(null);

/** Select the edit a tab names, where it is not already selected. */
export const selectTab = (edits: readonly PaneSourceEdit[], id: string | null): void => {
  const chosen = edits.find((edit) => edit.id === id);
  if (chosen !== undefined && !chosen.selected) chosen.select();
};

/** The region and Save retain the selected Resource's name through the closing transition. */
export const paneNames = (selected: PaneSourceEdit | undefined, lastName: string) => {
  const name = selected?.name ?? lastName;
  return { name, region: name ? `Editing ${name}` : 'Editing' };
};

/**
 * A name as the edit's tab reads it: under the Space Resource whose Map draws
 * the Resource, where one does (UI-55), so it reads apart from a Resource of the
 * same name on the outer Map. A control names both by their first line (UI-99).
 */
export const namedWithin = (edit: Pick<PaneSourceEdit, 'within'>, name: string): string =>
  edit.within === undefined ? name : `${titleName(edit.within)} / ${name}`;

/**
 * The question asked before a changed draft is discarded, naming its Resource
 * as its tab does, each Title by its short Title, as a sentence quotes one (UI-99).
 */
export const discardQuestion = (asking: PaneSourceEdit | null): string => {
  if (asking === null) return 'Discard your changes to ?';
  const named =
    asking.within === undefined
      ? asking.shortTitle
      : `${shortTitle(asking.within)} / ${asking.shortTitle}`;
  return `Discard your changes to ${named}?`;
};

/** The edit a discard question still names after its dialog opens or closes. */
export const askedWhile = (id: string | null, open: boolean): string | null => (open ? id : null);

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
export const endsOnClose = (edit: PaneSourceEdit | undefined): edit is PaneSourceEdit =>
  edit !== undefined && edit.editor.saving !== true && edit.editor.onCancel !== undefined;

/**
 * End `edit` as `paneEdits` holds it now, not as it was when a question about it
 * opened: where closing ends it, call `ending` and then its Cancel; where a
 * Save started meanwhile, or it has gone, do nothing.
 */
export const endPaneEdit = (
  paneEdits: readonly PaneSourceEdit[],
  edit: PaneSourceEdit,
  ending: () => void,
): void => {
  const now = paneEdits.find(({ id }) => id === edit.id);
  if (!endsOnClose(now)) return;
  ending();
  now.editor.onCancel?.();
};

/**
 * Close an edit from its tab: nothing while its Save runs, end it at once
 * where its draft is unchanged, and `ask` first where it has changed (ADR 0193).
 */
export const closeEdit = (
  edit: PaneSourceEdit,
  ask: (edit: PaneSourceEdit) => void,
  end: (edit: PaneSourceEdit) => void,
): void => {
  if (edit.editor.saving === true) return;
  if (edit.editor.changed === true) ask(edit);
  else end(edit);
};

/** End the edit an open question asked about, where one did. */
export const discardAsked = (
  asking: PaneSourceEdit | null,
  end: (edit: PaneSourceEdit) => void,
): void => {
  if (asking !== null) end(asking);
};

/**
 * The edits drawn before and no longer drawn whose Resource takes the focus
 * back: once the last edit ends, every one where the pane ended it from a
 * tab, or the focus was in the pane or nowhere when it ended, as after Save
 * or `Mod-Enter` (ADR 0192); none where the author has put the focus somewhere
 * else, and none while an edit stays open, which keeps the focus in the
 * pane (ADR 0193).
 */
export const focusReturns = (
  before: readonly PaneSourceEdit[],
  now: readonly PaneSourceEdit[],
  endedFromTab: boolean,
  focused: Element | null,
  popup: HTMLElement | null,
): readonly PaneSourceEdit[] => {
  if (now.length > 0) return [];
  const back =
    endedFromTab ||
    focused === null ||
    focused === focused.ownerDocument.body ||
    popup?.contains(focused) === true;
  return back ? before : [];
};

/** Keep the caret when Save is pressed from inside the pane. From elsewhere the button takes focus. */
export function keepPaneFocus(event: MouseEvent, popup: HTMLElement | null): void {
  if (popup?.contains(popup.ownerDocument.activeElement)) event.preventDefault();
}

/** Save at the pane's foot, for the selected edit: unavailable while a Save runs, or none is offered. */
export interface SaveCommand {
  readonly label: string;
  readonly disabled: boolean;
  readonly run: () => void;
}

const NOTHING = (): void => undefined;

/** The selected edit's Save, as the pane's foot draws it; named for the last edit while it goes. */
export const saveCommand = (selected: PaneSourceEdit | undefined, name: string): SaveCommand => {
  const save = selected?.editor.onSave;
  return {
    label: name ? `Save Resource ${name}` : 'Save Resource',
    disabled: save === undefined || selected?.editor.saving === true,
    run: save ?? NOTHING,
  };
};

export function closeFocusedTab(
  target: EventTarget | null,
  list: HTMLElement | null,
  edits: readonly PaneSourceEdit[],
  close: (edit: PaneSourceEdit) => void,
): boolean {
  if (!(target instanceof HTMLElement) || !list?.contains(target)) return false;
  const edit = edits.find(({ id }) => id === target.dataset['editId']);
  if (!endsOnClose(edit)) return false;
  close(edit);
  return true;
}

/**
 * Whether the focus is lost to the pane when an edit ends and others stay
 * open: the focus is nowhere, as when the focused tab or editor went, so the
 * selected edit's editor takes it (ADR 0193).
 */
export const focusLost = (
  before: readonly PaneSourceEdit[],
  now: readonly PaneSourceEdit[],
  focused: Element | null,
): boolean =>
  now.length > 0 &&
  before.some(({ id }) => !now.some((edit) => edit.id === id)) &&
  (focused === null || focused === focused.ownerDocument.body);

/**
 * Put the caret back in the selected edit's editor in `popup`, where the
 * focus was lost: it keeps the caret it had (ADR 0193).
 */
export function focusSelectedEditor(lost: boolean, popup: HTMLElement | null): void {
  if (lost)
    popup?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden]) [role="textbox"]')?.focus();
}

/**
 * Where the focus goes as the discard question closes: the selected edit's
 * editor, since the control that asked may have gone with its edit.
 */
export function selectedEditorIn(popup: HTMLElement | null): HTMLElement | null {
  return (
    popup?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden]) [role="textbox"]') ?? null
  );
}
