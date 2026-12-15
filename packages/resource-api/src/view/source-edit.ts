import { isStoredAsset, lineFeedText, type Answer, type AssetRef } from '../domain';
import type { Claim, ClaimOptions } from './index';
import type { ResourceHost, SourceTabRequest, ResumeSourceEdit } from './host';
import { BUSY_REFUSAL, refusalOf } from './refusal';
import { openWhere, opensAfterSave, settledEdit, type SavingEdit } from './source-save';

/**
 * A source-edited view's edit lifecycle, outside React: the draft, the text it
 * is measured against, whether a Save is under way, and taking and releasing
 * the edit's Claim. The view's component draws what `state` answers and calls
 * these operations; it decides none of them.
 */

/**
 * A running edit as its view draws it: the draft, the text it is measured
 * against, which is the text the edit began from or last Saved, whether a
 * Save is under way, and whether the edit holds its Claim.
 */
export interface SourceEditState extends SavingEdit {
  readonly claimed: boolean;
}

/** What the surface offers an edit, as its view was last handed it. */
export interface SourceEditOffer<C, M> {
  readonly content: C;
  readonly map: M;
  readonly commitContent?: ((next: C) => Promise<Answer>) | undefined;
  readonly commitMap?: ((next: M) => Promise<Answer>) | undefined;
  readonly store?: ((bytes: Blob) => Promise<AssetRef | { readonly refused: string }>) | undefined;
  readonly claim?: ((options?: ClaimOptions) => Claim | undefined) | undefined;
  readonly claimSourceEdit?: (() => Claim | undefined) | undefined;
}

/** Return to the existing draft, or begin editing this drawing when it has none. */
export function beginOrResumeSourceEdit(
  resume: ResumeSourceEdit | undefined,
  ownsDraft: boolean,
  begin: () => void,
  say: (refusal: string | null) => void,
  completeTitle?: () => boolean,
): void {
  if (completeTitle?.() === false) return;
  if (resume === undefined) begin();
  else if (resume() === 'busy') say(BUSY_REFUSAL);
  // Another drawing's refusal concerned starting this edit. The owning
  // drawing can still be showing why the draft could not be saved.
  else if (!ownsDraft) say(null);
}

/** Begin, unless completing a live Title rename first is refused. */
export function beginOnceTitleCompletes(begin: () => void, completeTitle?: () => boolean): void {
  if (completeTitle?.() !== false) begin();
}

/**
 * Whether `offer` lets an edit begin: it offers a content commit, storing and
 * a Claim, or, beside another open edit, a Claim to edit, which parks that
 * one (ADR 0193). The commits come back once this edit holds the Claim.
 */
export const mayBegin = <C, M>({
  commitContent,
  store,
  claim,
  claimSourceEdit,
}: SourceEditOffer<C, M>): boolean =>
  (commitContent !== undefined && store !== undefined && claim !== undefined) ||
  claimSourceEdit !== undefined;

/** The plugin's part in a Save. */
export interface SourceEditSaving {
  /** The media type a Save stores the draft as. */
  readonly mediaType: string;
  /** What is said where a Save failed rather than being refused. */
  readonly unsaved: string;
  /** Whether a Save leaves the Resource Open (ADR 0191). */
  readonly opensOnSave: boolean;
}

/** What an edit reaches beyond its own state. */
export interface SourceEditSurface<C, M> {
  /** The surface's offer as the edit is created. */
  readonly offered: SourceEditOffer<C, M>;
  /** Know the text stored at `url`, so it is not read again. */
  readonly remember: (url: AssetRef, text: string) => void;
  /** Say a refusal, or clear what was said. */
  readonly say: (refusal: string | null) => void;
}

export interface SourceEdit<C, M> {
  /** Hand the edit the surface's offer now, which each operation reads as it runs. */
  readonly offer: (offered: SourceEditOffer<C, M>) => void;
  /** The running edit, or `null`; the same value until it changes. */
  readonly state: () => SourceEditState | null;
  readonly subscribe: (listener: () => void) => () => void;
  /** Commit the Resource Open or Closed, saying a refusal. */
  readonly setOpen: (opens: boolean) => void;
  /** Begin an edit of `source`, where the surface offers authoring and none runs. */
  readonly begin: (source: string) => void;
  /** Replace the draft. */
  readonly type: (draft: string) => void;
  /** Store the draft and commit its URL, ending the edit where that lands. */
  readonly save: () => void;
  /** End the edit, committing nothing. */
  readonly cancel: () => void;
  /** Cancel, unless a Save is under way: a Save that is refused leaves its draft up. */
  readonly escape: () => void;
  /** Release the Claim because the edit's drawing is gone. */
  readonly drop: () => void;
}

/** A running edit and the Claim it holds, if it has taken one. */
interface Running extends SavingEdit {
  readonly claim: Claim | undefined;
}

const stateOf = (running: Running | null): SourceEditState | null =>
  running === null
    ? null
    : {
        draft: running.draft,
        base: running.base,
        saving: running.saving,
        claimed: running.claim !== undefined,
      };

export function createSourceEdit<
  C extends { readonly url: AssetRef },
  M extends { readonly open: boolean },
>(
  { mediaType, unsaved, opensOnSave }: SourceEditSaving,
  { offered, remember, say }: SourceEditSurface<C, M>,
): SourceEdit<C, M> {
  let offer = offered;
  let running: Running | null = null;
  let state: SourceEditState | null = null;
  const listeners = new Set<() => void>();

  /** Install the next edit, releasing a Claim it no longer holds. */
  const set = (next: Running | null): void => {
    if (next === running) return;
    const left = running?.claim;
    running = next;
    state = stateOf(next);
    if (left !== undefined && left !== next?.claim) left.release();
    for (const listener of [...listeners]) listener();
  };

  // Commit Open or Closed, answering its refusal, or none. A commit that
  // fails outright leaves the Resource as it was.
  const commitOpen = (opens: boolean): Promise<string | null> =>
    offer.commitMap?.({ ...offer.map, open: opens }).then(refusalOf, () => null) ??
    Promise.resolve(null);

  const setOpen = (opens: boolean): void => {
    if (offer.commitMap === undefined) return;
    say(null);
    void commitOpen(opens).then((refused) => {
      if (refused !== null) say(refused);
    });
  };

  const begin = (source: string): void => {
    if (!mayBegin(offer) || running !== null) return;
    const { claim, claimSourceEdit } = offer;
    const held = claim === undefined ? claimSourceEdit?.() : claim({ sourceEdit: true });
    if (held === undefined) {
      say(BUSY_REFUSAL);
      return;
    }
    say(null);
    // Compare with the editor’s LF line endings so an unchanged CRLF source stays untouched.
    set({ draft: source, base: lineFeedText(source), saving: false, claim: held });
  };

  const type = (draft: string): void => {
    if (running !== null) set({ ...running, draft });
  };

  const save = (): void => {
    if (running?.claim === undefined || running.saving) return;
    const { commitContent, store, commitMap } = offer;
    if (commitContent === undefined || store === undefined) return;
    const saved = running.draft;
    const next = lineFeedText(saved);
    // A Save also commits Open where the plugin asks for it and the
    // Resource is Closed on a surface that offers the commit (ADR 0191).
    const opens = opensOnSave && commitMap !== undefined && !offer.map.open;
    const commitOpened = (): Promise<string | null> => commitOpen(true);
    // The editor stays live while a Save runs: text typed meanwhile is a new
    // draft, which a Save that lands leaves up rather than discarding.
    const settle = (refused: string | null): void => {
      say(refused);
      set(settledEdit(running, refused, saved, next));
    };
    if (next === running.base) {
      // Nothing to store, so the edit ends before Open is committed, leaving
      // nothing to type into while it is answered; a refused Open is said as
      // a refusal from the rail would be.
      if (!opens) say(null);
      set(null);
      if (opens) void commitOpened().then(say);
      return;
    }
    set({ ...running, saving: true });
    void store(new Blob([next], { type: mediaType }))
      .then((answer) => {
        if (!isStoredAsset(answer)) return answer;
        remember(answer, next);
        return commitContent({ ...offer.content, url: answer });
      })
      .then(
        async (answer) => {
          const refused = refusalOf(answer);
          const opensNow = opensAfterSave(opens, refused, running?.draft, saved);
          // The text is saved whatever the Open answers, so the edit settles
          // first, leaving nothing to type into while Open is answered, and a
          // refused Open is said as a refusal from the rail would be.
          settle(refused);
          const openRefused = await openWhere(opensNow, commitOpened);
          say(refused ?? openRefused);
        },
        // A store or commit that fails outright, as a network failure, a
        // server error or a timeout does, keeps the draft and Save, to retry.
        () => settle(unsaved),
      );
  };

  const cancel = (): void => {
    say(null);
    set(null);
  };

  return {
    offer: (next) => {
      offer = next;
    },
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setOpen,
    begin,
    type,
    save,
    cancel,
    escape: () => {
      if (running?.saving !== true) cancel();
    },
    drop: () => {
      if (running?.claim !== undefined) set({ ...running, claim: undefined });
    },
  };
}

export function beginSourceTab(
  open: ResourceHost['openSourceTab'],
  request: SourceTabRequest,
  begin: (source: string) => void,
): void {
  if (open === undefined) begin(request.text);
  else open(request);
}
export function sourceAuthorable<C, M>(
  open: ResourceHost['openSourceTab'],
  offer: SourceEditOffer<C, M>,
): boolean {
  return open !== undefined || mayBegin(offer);
}
