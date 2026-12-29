import {
  createObservableState,
  type ObserverErrorReporter,
  type ObservableState,
} from '@project/persistence';
import type { MapGraphListMap } from '@project/ui';

/**
 * The delete confirmation: one question, asked before any deletion runs.
 *
 * A delete command arms it by naming what it deletes and handing over the
 * deletion to run; the dialog at the App root answers it. This module owns the
 * interaction's lifetime — arming, cancellation and the busy state — and, for
 * each kind of subject, only the words the question and its confirming answer
 * are asked in (`SUBJECT_WORDING`, `DELETE_ACTION_LABELS`). What is deleted,
 * what the question says about it beyond those words and where its outcome is
 * reported are all the arming command's.
 */

/**
 * Where the caret goes when the confirmation closes and the control that armed
 * it is no longer in the document. Named by the arming surface; `null` from it,
 * or no fallback at all, leaves the choice to the dialog primitive.
 */
export type FocusFallback = () => HTMLElement | SVGElement | null;

/**
 * The kinds of subject a delete question asks about; several Edges are asked
 * about as one. `removal` and `removals` are Remove from Map's question about
 * one Resource or several, asked only when Edges would go with them (UI-85).
 */
export type DeleteSubjectKind =
  'map' | 'graph' | 'resource' | 'edge' | 'edges' | 'removal' | 'removals';

/**
 * What the question is about: its kind, and the short Title or name it is
 * asked by. Several Resources are asked about by a count, which is not quoted.
 */
export interface DeleteSubject {
  readonly kind: DeleteSubjectKind;
  readonly name: string;
}

/** What a subject is deleted from: the Space itself, or the Map named by its short Title. */
export type DeleteScope = 'space' | { readonly map: string };

/** Everything the confirmation says: its question (`deleteQuestionTitle`) and what goes under it. */
export interface DeleteQuestionWords {
  readonly subject: DeleteSubject;
  /** What the subject is deleted from, or `null` to ask about the subject alone. */
  readonly from: DeleteScope | null;
  /** What the deletion deletes; each `\n` starts a line of its own. */
  readonly description: string;
  /**
   * The Maps the deletion reaches, each with the Graphs it owns beneath it;
   * drawn under the description, and not at all when empty.
   */
  readonly reach?: readonly MapGraphListMap[];
}

/**
 * How a question asks about each kind of subject: its verb, and whether it
 * quotes the subject's name. Remove from Map's question asks to remove rather
 * than delete, because the Resource stays in the Space. An Edge question's
 * subject already says Edge, and a count of Resources is no name, so neither
 * is quoted.
 */
const SUBJECT_WORDING = {
  map: { verb: 'Delete', quoted: true },
  graph: { verb: 'Delete', quoted: true },
  resource: { verb: 'Delete', quoted: true },
  edge: { verb: 'Delete', quoted: false },
  edges: { verb: 'Delete', quoted: false },
  removal: { verb: 'Remove', quoted: true },
  removals: { verb: 'Remove', quoted: false },
} as const satisfies Record<
  DeleteSubjectKind,
  { readonly verb: 'Delete' | 'Remove'; readonly quoted: boolean }
>;

/**
 * The question itself, in its subject's wording (`SUBJECT_WORDING`). A
 * question that names what the subject is deleted from quotes that scope's
 * name too, so a Title that reads as a sentence still reads as a name.
 */
export const deleteQuestionTitle = ({
  subject,
  from,
}: Pick<DeleteQuestionWords, 'subject' | 'from'>): string => {
  const { verb, quoted } = SUBJECT_WORDING[subject.kind];
  const name = quoted ? `“${subject.name}”` : subject.name;
  if (from === null) return `${verb} ${name}?`;
  return `${verb} ${name} from ${from === 'space' ? 'this Space' : `“${from.map}”`}?`;
};

export const reachLabel = (kind: DeleteSubjectKind): string =>
  SUBJECT_WORDING[kind].verb === 'Remove' ? 'Graphs that lose Edges' : 'What the deletion reaches';

/** The confirming answer, naming what it deletes. */
export const DELETE_ACTION_LABELS = {
  map: 'Delete Map',
  graph: 'Delete Graph',
  resource: 'Delete Resource',
  edge: 'Delete Edge',
  edges: 'Delete Edges',
  removal: 'Remove from Map',
  removals: 'Remove from Map',
} as const satisfies Record<DeleteSubjectKind, string>;

type RenewDeleteQuestion = { readonly kind: 'renew'; readonly question: DeleteQuestion };

export const renewedDeleteQuestion = (question: DeleteQuestion): DeleteQuestion | undefined =>
  question.renewed ? question : undefined;

export const renewedDeleteAnswer = (
  renewal: DeleteQuestion | undefined,
  findAnswer: () => HTMLElement | null,
): (() => HTMLElement | null) | undefined => (renewal === undefined ? undefined : findAnswer);

export interface DeleteQuestion extends DeleteQuestionWords {
  /** Whether this question replaces one whose Edge reach changed. */
  readonly renewed?: boolean;
  /**
   * The deletion Delete runs. It reports its own outcome — a refusal reaches
   * the author through the channel the command already tells them on — and the
   * confirmation stands until what it answers settles. A returned renewal
   * replaces the standing question.
   */
  readonly run:
    | (() => void | Promise<void>)
    | (() => RenewDeleteQuestion | undefined | Promise<RenewDeleteQuestion | undefined>);
  /** The arming surface's focus fallback, or `null` when it names none. */
  readonly focusFallback: FocusFallback | null;
}

export interface DeleteConfirmationState {
  /** The question standing, or `null` when none is. */
  readonly pending: DeleteQuestion | null;
  /** Whether the standing question is running its deletion. */
  readonly deleting: boolean;
}

export interface DeleteConfirmation {
  readonly getState: () => DeleteConfirmationState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Ask the question without deleting anything. Replaces any prior question. */
  readonly arm: (question: DeleteQuestion) => void;
  /** Dismiss the question without running its deletion. Withheld while it runs. */
  readonly cancel: () => void;
  /** Run the standing question's deletion, once. */
  readonly confirm: () => void;
  readonly dispose: () => void;
}

export interface DeleteConfirmationDependencies {
  /** Space Authoring, read for the moment the stored Space replaces the working one. */
  readonly authoring: {
    readonly getState: () => { readonly replacementEpoch: number };
    readonly subscribe: (listener: () => void) => () => void;
  };
  readonly reportObserverError?: ObserverErrorReporter | undefined;
}

const NONE: DeleteConfirmationState = { pending: null, deleting: false };

export function createDeleteConfirmation({
  authoring,
  reportObserverError = (error) => console.error('Delete confirmation observer failed', error),
}: DeleteConfirmationDependencies): DeleteConfirmation {
  const observable: ObservableState<DeleteConfirmationState> = createObservableState(
    NONE,
    reportObserverError,
  );
  let disposed = false;
  /** Bumped when the interaction is discarded or superseded. */
  let interactionEpoch = 0;

  const publish = (state: DeleteConfirmationState): void => {
    if (!disposed) observable.publish(state);
  };

  // A question is about the Space it was asked over: when the stored Space
  // replaces the working one, the question and any late answer are discarded.
  let replacementEpoch = authoring.getState().replacementEpoch;
  const unsubscribeAuthoring = authoring.subscribe(() => {
    const state = authoring.getState();
    if (state.replacementEpoch === replacementEpoch) return;
    replacementEpoch = state.replacementEpoch;
    interactionEpoch += 1;
    if (observable.getState() !== NONE) publish(NONE);
  });

  // An async function runs to its first `await` within the call, so the
  // deletion starts within the press, and a synchronous throw still arrives as
  // a rejection.
  const settle = async (run: DeleteQuestion['run']): Promise<DeleteQuestion | undefined> => {
    try {
      const next = await run();
      return next?.kind === 'renew' ? next.question : undefined;
    } catch (error) {
      reportObserverError(error);
      return undefined;
    }
  };

  return {
    getState: observable.getState,
    subscribe: observable.subscribe,
    arm: (question) => {
      interactionEpoch += 1;
      publish({ pending: question, deleting: false });
    },
    cancel: () => {
      if (observable.getState().deleting) return;
      interactionEpoch += 1;
      publish(NONE);
    },
    confirm: () => {
      const { pending, deleting } = observable.getState();
      if (pending === null || deleting) return;
      const atConfirm = interactionEpoch;
      publish({ pending, deleting: true });
      const stand = (next: DeleteQuestion | undefined): void => {
        if (disposed || atConfirm !== interactionEpoch) return;
        publish(next === undefined ? NONE : { pending: next, deleting: false });
      };
      void settle(pending.run).then(stand).catch(reportObserverError);
    },
    dispose: () => {
      disposed = true;
      interactionEpoch += 1;
      unsubscribeAuthoring();
      observable.clearSubscribers();
    },
  };
}
