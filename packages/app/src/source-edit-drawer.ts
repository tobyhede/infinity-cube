import { createSourceEditorDrawerStore, type SourceEditorDrawerStore } from '@project/ui';
import type { CSSProperties } from 'react';
import { z } from 'zod';
import { shortTitle, titleName, type SpaceSnapshot, type UUID } from '@project/core';
import { graphPaint, type DrawerSourceEdit } from '@project/ui';
import type { OpenSpace, OpenSpaces } from './open-spaces';
import { bindingOf, EDITOR_DRAWER_KEYS } from './key-bindings';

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

/** The edits the drawer drew last, and the id of the one it drew selected. */
export interface DrawnSelection {
  readonly edits: readonly DrawerSourceEdit[];
  readonly id: string | null;
}

/**
 * The edit the drawer shows: the one that holds the Claim (ADR 0193). Each
 * surface says whether its edit holds it in its own layout effect, so for a
 * render the edits can disagree. An edit newly saying it is selected, which
 * did not say so when last drawn, wins over the one drawn selected before,
 * which has not yet said it parked; with none
 * saying so, the one drawn selected stays, and where it ended, the edit
 * beside it as the gate chooses it (ED-84): the next one, or else the one
 * before. The cases are held by `packages/app/test/source-edit-drawer.test.tsx`,
 * "is the edit the gate chose where %s".
 */
export const selectedEdit = (
  edits: readonly DrawerSourceEdit[],
  was: DrawnSelection,
): DrawerSourceEdit | undefined => {
  const saidBefore = (edit: DrawerSourceEdit): boolean =>
    was.edits.some(({ id, selected }) => id === edit.id && selected);
  const newly = edits.find((edit) => edit.selected && edit.id !== was.id && !saidBefore(edit));
  if (newly !== undefined) return newly;
  const still = edits.find(({ id }) => id === was.id);
  if (still !== undefined) return still;
  const at = was.edits.findIndex(({ id }) => id === was.id);
  const open = (edit: DrawerSourceEdit): DrawerSourceEdit | undefined =>
    edits.find(({ id }) => id === edit.id);
  const beside =
    at < 0
      ? undefined
      : (was.edits.slice(at + 1).find(open) ?? was.edits.slice(0, at).reverse().find(open));
  return (beside === undefined ? undefined : open(beside)) ?? edits.at(-1);
};

/** What the drawer drew this render: `was` itself where nothing it holds changed. */
export const drawnSelection = (
  was: DrawnSelection,
  edits: readonly DrawerSourceEdit[],
  selected: DrawerSourceEdit | undefined,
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
export const selectTab = (edits: readonly DrawerSourceEdit[], id: string | null): void => {
  const chosen = edits.find((edit) => edit.id === id);
  if (chosen !== undefined && !chosen.selected) chosen.select();
};

/** The region and Save retain the selected Resource's name through the closing transition. */
export const drawerNames = (selected: DrawerSourceEdit | undefined, lastName: string) => {
  const name = selected?.name ?? lastName;
  return { name, region: name ? `Editing ${name}` : 'Editing' };
};

/**
 * A name as the edit's tab reads it: under the Space Resource whose Map draws
 * the Resource, where one does (UI-55), so it reads apart from a Resource of the
 * same name on the outer Map. A control names both by their first line (UI-99).
 */
export const namedWithin = (edit: Pick<DrawerSourceEdit, 'within'>, name: string): string =>
  edit.within === undefined ? name : `${titleName(edit.within)} / ${name}`;

/**
 * The question asked before a changed draft is discarded, naming its Resource
 * as its tab does, each Title by its short Title, as a sentence quotes one (UI-99).
 */
export const discardQuestion = (asking: DrawerSourceEdit | null): string => {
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

/** End the edit an open question asked about, where one did. */
export const discardAsked = (
  asking: DrawerSourceEdit | null,
  end: (edit: DrawerSourceEdit) => void,
): void => {
  if (asking !== null) end(asking);
};

/**
 * The edits drawn before and no longer drawn whose Resource takes the focus
 * back: once the last edit ends, every one where the drawer ended it from a
 * tab, or the focus was in the drawer or nowhere when it ended, as after Save
 * or `Mod-Enter` (ADR 0192); none where the author has put the focus somewhere
 * else, and none while an edit stays open, which keeps the focus in the
 * drawer (ADR 0193).
 */
export const focusReturns = (
  before: readonly DrawerSourceEdit[],
  now: readonly DrawerSourceEdit[],
  endedFromTab: boolean,
  focused: Element | null,
  popup: HTMLElement | null,
): readonly DrawerSourceEdit[] => {
  if (now.length > 0) return [];
  const back =
    endedFromTab ||
    focused === null ||
    focused === focused.ownerDocument.body ||
    popup?.contains(focused) === true;
  return back ? before : [];
};

/** Keep the caret when Save is pressed from inside the drawer. From elsewhere the button takes focus. */
export function keepDrawerFocus(event: MouseEvent, popup: HTMLElement | null): void {
  if (popup?.contains(popup.ownerDocument.activeElement)) event.preventDefault();
}

/** Save at the drawer's foot, for the selected edit: unavailable while a Save runs, or none is offered. */
export interface SaveCommand {
  readonly label: string;
  readonly disabled: boolean;
  readonly run: () => void;
}

const NOTHING = (): void => undefined;

/** The selected edit's Save, as the drawer's foot draws it; named for the last edit while it goes. */
export const saveCommand = (selected: DrawerSourceEdit | undefined, name: string): SaveCommand => {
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
  edits: readonly DrawerSourceEdit[],
  close: (edit: DrawerSourceEdit) => void,
): boolean {
  if (!(target instanceof HTMLElement) || !list?.contains(target)) return false;
  const edit = edits.find(({ id }) => id === target.dataset['editId']);
  if (!endsOnClose(edit)) return false;
  close(edit);
  return true;
}

/**
 * Whether the focus is lost to the drawer when an edit ends and others stay
 * open: the focus is nowhere, as when the focused tab or editor went, so the
 * selected edit's editor takes it (ADR 0193).
 */
export const focusLost = (
  before: readonly DrawerSourceEdit[],
  now: readonly DrawerSourceEdit[],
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

interface SpaceSourceTabs {
  readonly replacementEpoch: number;
  readonly drawer: SourceEditorDrawerStore;
}

/** A stored Space replacement starts a fresh drawer. Pending saves can only publish to the old one. */
export function sourceTabsForSpace(
  replacementEpoch: number,
  previous?: SpaceSourceTabs,
): SpaceSourceTabs {
  if (previous?.replacementEpoch === replacementEpoch) return previous;
  return { replacementEpoch, drawer: createSourceEditorDrawerStore() };
}

/** Whether any of these edits holds a draft whose changes are not saved. */
export const holdsUnsavedDraft = (edits: readonly DrawerSourceEdit[]): boolean =>
  edits.some(({ editor }) => editor.changed === true);

/**
 * Let Exit ask whether `drawer`, the Editor Drawer of Space `ownSpaceId`,
 * holds unsaved drafts, which exiting that Space discards (ADR 0198).
 * Answers the unregister, and nothing off Open Spaces.
 */
export function offerUnsavedDrafts(
  spaces: Pick<OpenSpaces, 'registerUnsavedDrafts'> | null,
  ownSpaceId: UUID,
  drawer: Pick<SourceEditorDrawerStore, 'edits'>,
): (() => void) | undefined {
  return spaces?.registerUnsavedDrafts(ownSpaceId, () => holdsUnsavedDraft(drawer.edits()));
}

export function refreshTabNames(
  drawer: Pick<SourceEditorDrawerStore, 'edits'>,
  resources: SpaceSnapshot['resources'],
) {
  for (const edit of drawer.edits()) {
    const resource = resources.find(({ id }) => id === edit.resourceId);
    if (resource)
      edit.rename?.(titleName(resource.document.title), shortTitle(resource.document.title));
  }
}

/**
 * End the edits in `drawer` of each Resource of a composed Space other than
 * `ownSpaceId` when that Space accepts a stored replacement (ADR 0198),
 * wherever its edits are drawn. A Resource id names one Resource in the
 * whole aggregate (SR-6), so its edits are that Space's. Answers the
 * unsubscribe, and nothing off Open Spaces.
 */
export function endReplacedEdits(
  spaces: Pick<OpenSpaces, 'getState' | 'subscribe'> | null,
  ownSpaceId: string,
  drawer: Pick<SourceEditorDrawerStore, 'end' | 'edits'>,
): (() => void) | undefined {
  if (spaces === null) return undefined;
  const followed = new Map<OpenSpace, () => void>();
  const follow = (space: OpenSpace): (() => void) => {
    const { authoring } = space.app;
    const resourceIds = () =>
      authoring.getState().session.working.resources.map(({ id }): string => id);
    let epoch = authoring.getState().replacementEpoch;
    const known = new Set(resourceIds());
    return authoring.subscribe(() => {
      const now = authoring.getState().replacementEpoch;
      const ids = resourceIds();
      if (now !== epoch) {
        drawer.end(new Set([...known, ...ids]));
        known.clear();
        epoch = now;
      }
      for (const id of ids) known.add(id);
      refreshTabNames(drawer, authoring.getState().session.working.resources);
    });
  };
  const sync = () => {
    const composed = spaces.getState().composed.filter(({ id }) => id !== ownSpaceId);
    for (const [space, unfollow] of followed) {
      if (composed.includes(space)) continue;
      unfollow();
      followed.delete(space);
    }
    for (const space of composed) if (!followed.has(space)) followed.set(space, follow(space));
  };
  sync();
  const unsubscribe = spaces.subscribe(sync);
  return () => {
    unsubscribe();
    for (const unfollow of followed.values()) unfollow();
    followed.clear();
  };
}
