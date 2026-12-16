import type { MapId, GraphId, UUID } from '@project/core';
import { loadSpaceSnapshot, type Space } from '@project/graph';
import { resolveProductDestination } from '@project/http';
import {
  canRetry,
  createObservableState,
  createSpaceSessionRegistry,
  createWorkingSpaceLoader,
  type LoadedSpace,
  type ObserverErrorReporter,
  type SpaceBackend,
  type SpaceSession,
  type SpaceSessionState,
} from '@project/persistence';
import {
  createBrowserLocation,
  holdsMove,
  NavigationUnavailableError,
  type NavigationHold,
  type BrowserLocation,
  type HistoryApi,
} from './browser-location';
import { composeApp, type ComposedApp } from './compose-app';
import { createPluginGate, type PluginGate } from './plugin-host/plugin-gate';
import { createMountedEdits, type MountedEdits } from './mounted-edits';
import { sameMapOpening } from './destination-coordination';
import { destinationOpening, type DestinationOpening } from './destination-opening';
import type { Fullscreen } from './presenting-fullscreen';
import type { PresentationLinks } from './presentation-link';
import {
  createSpaceResourceLifecycle,
  type SpaceResourceAuthoring,
} from './space-resource-lifecycle';
import type { SpaceResourceFraming } from './space-resource-framing';

export interface OpenSpace {
  readonly id: UUID;
  readonly session: SpaceSession;
  readonly app: ComposedApp;
  /**
   * Authoring the Space Resources this Space holds.
   *
   * Carried on the entry rather than composed inside the app because it is
   * written over the *registry*, not over one session: creating, referencing
   * and deleting a Space Resource are Edits across several Spaces, and the registry
   * is what holds the others. Every entry names the same one — which is why it
   * is required rather than optional, and why an app is never composed half
   * able to author a Space Resource.
   */
  readonly spaceResources: SpaceResourceAuthoring;
}

export interface SpaceHold {
  readonly entry: OpenSpace;
  readonly release: () => Promise<void>;
}

export interface OpenSpacesState {
  readonly composed: readonly OpenSpace[];
  readonly replacingImage: boolean;
  readonly activeSpaceId: UUID | null;
  readonly entries: readonly OpenSpace[];
  /**
   * The Space each open Space was entered from, or `null` for one opened
   * directly. Every open Space has an entry; the map is total over `entries`.
   *
   * This is the **Opener** CONTEXT.md gives the open set, and it is
   * display-only: Open Spaces draws the set as the tree that crossing makes,
   * each Space under the one it was entered from. Nothing acts on it — Exit
   * closes one Space whether or not anything hangs off it (ADR 0068), so this
   * asserts a history and never a containment.
   *
   * **Off {@link OpenSpace} on purpose.** An entry's object identity is
   * load-bearing here — `retired` is a `WeakSet` of them, `compositions`
   * caches the promise that produced one, and the browser location follows
   * `entry.app` by reference — so re-homing by spreading a new entry would
   * leave those three holding an object no longer in `entries`. The opener is
   * a fact about the session rather than about the composition, so it is keyed
   * by Space Id beside them.
   *
   * **The opener is recorded once, at the crossing that first opened the
   * Space.** A Space already open keeps the opener it joined the set with, so
   * `enter` and `open` racing for the same Space cannot disagree about it, and
   * neither can a reader crossing back into somewhere they have already been.
   */
  readonly openedFrom: ReadonlyMap<UUID, UUID | null>;
}

export type ExitSpaceResult =
  | { readonly kind: 'exited' }
  | { readonly kind: 'warning'; readonly warnings: readonly ExitWarning[] }
  | {
      readonly kind: 'refused';
      readonly refusal:
        | { readonly code: 'meta-space-permanent' }
        | {
            readonly code: 'persistence-recovery-required';
            readonly recovery: 'retry' | 'resolve-conflict';
          };
    };

/**
 * What Exit warns about before it leaves a Space, each a loss the author
 * accepts by confirming: work the server rejected, and the drafts of the
 * Space's source tabs that are not saved (ADR 0198).
 */
export type ExitWarning = 'persistence-rejected' | 'unsaved-drafts';

/** The warnings an Exit was confirmed over. */
export interface ExitConfirmation {
  readonly warnings: readonly ExitWarning[];
}

/** A Space the Open Spaces menu names: the Opener, and every row of the listing. */
export interface NamedSpace {
  readonly spaceId: UUID;
  readonly title: string;
}

/**
 * One row of the Open Spaces menu, and how deep it hangs in the tree crossing makes.
 *
 * The set of open Spaces is a **tree**, not a path: each entry remembers the
 * Space it was entered from, so `Meta ▸ Platform ▸ Design system` and a second
 * Space opened straight off Meta are both in it at once. `depth` is what the
 * menu indents by, and it is derived from the crossing rather than stored, so a
 * row cannot claim a depth its opener does not give it.
 */
export interface OpenListingRow extends NamedSpace {
  readonly depth: number;
  readonly open: true;
  readonly persistence: SpaceSessionState['persistence'];
}

/**
 * The one row that is not backed by an open entry: a closed Meta.
 *
 * `CONTEXT.md`'s rule — "The Meta Space is always listed first, whether or not
 * it is open" — is what makes this arm possible at all, and the only Space it
 * is ever drawn for: every other Space that is not open is not in the listing,
 * having nowhere to hang.
 */
export interface ClosedListingRow extends NamedSpace {
  readonly depth: 0;
  readonly open: false;
}

/** Every row the Open Spaces menu draws, Meta first whether or not it is open. */
export type ListingRow = OpenListingRow | ClosedListingRow;

/**
 * What choosing a row from the Open Spaces menu does, named for `CONTEXT.md`'s
 * "Selecting an entry switches to that Space".
 *
 * `switched` and `opened` carry the Space's title, read off the entry `select`
 * itself just produced. `refused` carries none: the only way to reach it is a
 * non-Meta Space that closed between the listing being drawn and the row being
 * chosen, and `OpenSpaces` holds no title for a Space that is not
 * open — the reader who drew the row is the one still holding it.
 */
export type SelectSpaceResult =
  | { readonly kind: 'switched'; readonly title: string }
  | { readonly kind: 'opened'; readonly title: string }
  | { readonly kind: 'refused'; readonly code: 'space-not-open' };

export interface OpenSpaces {
  readonly metaSpaceId: UUID;
  /**
   * The page's one Claim chain and exclusive gate (ADR 0142): every Space
   * composed here shares it, so exclusive work in one withdraws every Edit in
   * all of them, and every plugin surface claims on it.
   */
  readonly pluginGate: PluginGate;
  /**
   * Every row the Open Spaces menu draws, Meta first whether or not it is open,
   * then the tree the rest of the open set makes below it.
   *
   * **Derived, not stored** — computed from {@link getState} and memoized on
   * that state's identity, so a caller reading it once per render does no more
   * work than the state actually changing. Meta's title is its live session's
   * while it is open, and otherwise the one startup read from the aggregate it
   * loaded — so naming Meta never waits on, or fails with, a Space list read.
   * `packages/app/test/open-spaces.test.tsx` holds both halves.
   */
  readonly listing: () => readonly ListingRow[];
  /** The Space `spaceId` was entered from, or `null` at the root or with nothing open. */
  readonly opener: (spaceId: UUID) => NamedSpace | null;
  /**
   * Choose a row from the Open Spaces menu: switch to an open Space, open a
   * closed Meta or a still-drawn Opener with no new Opener, or refuse anything else.
   *
   * Load failures still throw rather than answering `refused` — a refusal is
   * only ever a non-Meta Space closing between the listing being drawn and the
   * row being chosen, never a failed load. Selecting the Space already on the canvas answers
   * `switched`.
   */
  readonly select: (spaceId: UUID) => Promise<SelectSpaceResult>;
  readonly getState: () => OpenSpacesState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly entry: (spaceId: UUID) => OpenSpace | undefined;
  readonly open: (spaceId: UUID, selection?: MapId) => Promise<OpenSpace>;
  /** Hold one drawing without listing its Space or changing the active canvas. */
  readonly hold: (spaceId: UUID) => Promise<SpaceHold>;
  /** Wait for queued and in-flight writes before another Space refers to their result. */
  readonly waitForPersistence: (spaceId: UUID) => Promise<boolean>;
  readonly openPath: (pathname: string) => Promise<{
    readonly opened: OpenSpace;
    readonly opening?: DestinationOpening;
  }>;
  readonly enter: (
    spaceId: UUID,
    selection?: MapId,
    graph?: GraphId,
    framing?: SpaceResourceFraming,
    openerSpaceId?: UUID,
  ) => Promise<OpenSpace>;
  /**
   * The camera Enter asked the first canvas showing to take, or `undefined`.
   *
   * Peeked, not consumed: `packages/app/test/open-spaces.test.tsx` holds that a
   * second read still answers the same seed, and that a later Enter of a Space
   * already shown does not write one.
   */
  readonly openingFraming: (entry: OpenSpace) => SpaceResourceFraming | undefined;
  readonly switchTo: (spaceId: UUID) => Promise<OpenSpace>;
  readonly exit: (spaceId: UUID, confirmation?: ExitConfirmation) => Promise<ExitSpaceResult>;
  /**
   * Let Exit ask whether a Space's Editor Drawer holds unsaved drafts, which
   * exiting discards. Answers the unregister.
   */
  readonly registerUnsavedDrafts: (spaceId: UUID, unsaved: () => boolean) => () => void;
  readonly spaceResources: SpaceResourceAuthoring;
  /**
   * Whether the page reports that its Edits are kept in it only (ADR 0131).
   * Only a mounted session ever leaves `quiet`, on the first Edit any of its
   * Spaces commits.
   */
  readonly mountedEdits: MountedEdits;
  /**
   * The browser's location, following whichever Space is on the canvas.
   *
   * One module for the session rather than one per Space: there is one history
   * stack, and N compositions each holding the position they last synced to
   * would be N modules disagreeing about it. `openPath` is the
   * pathname-to-opening direction and this is its inverse, so both live with
   * the one model that knows how many Spaces there are.
   */
  readonly browserLocation: BrowserLocation;
}

export interface OpenSpacesOptions {
  readonly backend: SpaceBackend;
  readonly metaSpaceId: UUID;
  /** Meta's title as the aggregate startup loaded stored it. */
  readonly metaSpaceTitle: string;
  readonly newId: () => UUID;
  /**
   * What the browser is asked for, required with no default (ADR 0109).
   *
   * `createSpaceStartup` supplies the one adapter over `window`; a test supplies
   * a recording one. A default here would put the ambient browser back behind
   * the one owner that is supposed to name it.
   */
  readonly history: HistoryApi;
  /**
   * What Present asks to put fullscreen, required with no default for the
   * reason `history` is: `main.tsx` supplies the one adapter over `document`,
   * and a test or a story supplies one of its own. A default would let a mount
   * lose fullscreen without anything saying so.
   */
  readonly fullscreen: Fullscreen;
  /**
   * The browser every composed Space's presentations reach Notes windows
   * through (ADR 0129), required with no default for the reason `fullscreen`
   * is: `main.tsx` supplies the one adapter over `BroadcastChannel`, and a test
   * or a story supplies one of its own.
   */
  readonly presentations: PresentationLinks;
  readonly reportObserverError?: ObserverErrorReporter;
  /**
   * Whether this session is Mounting an aggregate (ADR 0130): every Space it
   * composes marks its Edits as lost on reload (ADR 0131), and its addresses
   * carry the mounted `source`. Absent, it is not.
   */
  readonly mounted?: boolean | undefined;
  /**
   * The Spaces the aggregate, as read when the application opened, holds
   * because a plugin is missing (ADR 0142), which Space Authoring reads before
   * deleting a Resource of a missing kind. Absent, none is.
   */
  readonly heldSpaceIds?: readonly UUID[] | undefined;
}

interface ValidatedLoadedSpace {
  readonly loaded: LoadedSpace;
  readonly space: Space;
}

interface FirstCanvasSeed {
  selection?: MapId;
  graph?: GraphId;
  framing?: SpaceResourceFraming;
}

const validateLoadedSpace = (loaded: LoadedSpace): ValidatedLoadedSpace => {
  const runtime = loadSpaceSnapshot(loaded.snapshot);
  if (!runtime.ok) {
    throw new Error(
      `The backend returned an invalid space:\n${runtime.errors.map((error) => `  - ${error.message}`).join('\n')}`,
    );
  }
  return { loaded, space: runtime.space };
};

/** What one open entry contributes to the tree, before depth is derived. */
interface OpenSpaceTreeRow extends NamedSpace {
  /** The Space this one was entered from — the Opener — or `null` at the root. */
  readonly from: UUID | null;
  readonly persistence: SpaceSessionState['persistence'];
}

/**
 * Every open Space, depth-first from the root, in the order they were opened.
 *
 * A tree because `from` makes one — and drawing it as a tree rather than as a
 * flat list is what lets the Open Spaces menu say *where* a Space is as well as
 * that it is open. A flat list would put a Space three crossings down beside
 * the root with nothing to tell them apart but their names, which is exactly
 * the confusion the bar's Opener control exists to remove.
 *
 * Siblings keep the order the caller lists them in, which is the order the
 * reader opened them. Nothing sorts them here: an Open Spaces menu that
 * reordered itself as the reader moved would move the row they were aiming at.
 *
 * **Every `from` names a Space that is open**, which is what makes the walk
 * total: entries begin that way and `retireOpenSpace` re-homes the rows below
 * the Space it closes. Without that invariant this drops a Space whose opener
 * exited — still open, and not in the list that is the only way back to it.
 *
 * **Meta is the one exception to both rules**: it draws first at the root
 * whatever opened it, with what was Entered from it beneath. A Space Resource
 * may target Meta, so Meta can have an Opener, and hung by it Meta would draw
 * under that Space where the menu promises it on top (`open-spaces.test.tsx`).
 */
const openTree = (
  rows: readonly OpenSpaceTreeRow[],
  metaSpaceId: UUID,
): readonly OpenListingRow[] => {
  const parent = (row: OpenSpaceTreeRow): UUID | null =>
    row.spaceId === metaSpaceId ? null : row.from;
  const below = (from: UUID | null, depth: number): readonly OpenListingRow[] =>
    rows
      .filter((row) => parent(row) === from)
      .sort(
        (left, right) =>
          Number(right.spaceId === metaSpaceId) - Number(left.spaceId === metaSpaceId),
      )
      .flatMap((row) => [
        {
          spaceId: row.spaceId,
          title: row.title,
          depth,
          open: true as const,
          persistence: row.persistence,
        },
        ...below(row.spaceId, depth + 1),
      ]);
  return below(null, 0);
};

/**
 * Every row the Open Spaces menu draws, Meta first whether or not it is open.
 *
 * Meta's own row folds the two facts CONTEXT.md's rule is about into one
 * derivation: closed, it is a synthetic root row named from startup; open, it
 * is wherever `openTree` puts it — which is always first, by that same rule.
 */
const buildListing = (
  state: OpenSpacesState,
  metaSpaceId: UUID,
  metaSpaceTitle: string,
): readonly ListingRow[] => {
  const openRows = openTree(
    state.entries.map((entry) => ({
      spaceId: entry.id,
      title: entry.session.getState().working.document.title,
      from: state.entries.some((candidate) => candidate.id === state.openedFrom.get(entry.id))
        ? (state.openedFrom.get(entry.id) ?? null)
        : null,
      persistence: entry.session.getState().persistence,
    })),
    metaSpaceId,
  );
  if (state.entries.some((entry) => entry.id === metaSpaceId)) return openRows;
  const closedMeta: ClosedListingRow = {
    spaceId: metaSpaceId,
    title: metaSpaceTitle,
    depth: 0,
    open: false,
  };
  return [closedMeta, ...openRows];
};

/** Keep unsaved working changes available for retry, correction or conflict resolution. */
const needsRecovery = (session: SpaceSession): boolean => {
  const { persistence } = session.getState();
  return (
    canRetry(persistence) ||
    persistence.kind === 'conflicted' ||
    persistence.kind === 'rejected' ||
    persistence.kind === 'refused'
  );
};

/** Resolve once a session no longer needs recovery. */
const recovered = (session: SpaceSession): Promise<void> =>
  new Promise((resolve) => {
    const unsubscribe = session.subscribe(() => {
      if (needsRecovery(session)) return;
      unsubscribe();
      resolve();
    });
  });

/**
 * Every warning an Exit owes before it leaves a Space, in a fixed order, so
 * one question covers them all and confirming it confirms each.
 */
const exitWarnings = (
  persistence: SpaceSessionState['persistence'],
  unsavedDrafts: boolean,
): readonly ExitWarning[] => [
  ...(persistence.kind === 'rejected' || persistence.kind === 'refused'
    ? (['persistence-rejected'] as const)
    : []),
  ...(unsavedDrafts ? (['unsaved-drafts'] as const) : []),
];

const confirmsEvery = (
  confirmation: ExitConfirmation | undefined,
  warnings: readonly ExitWarning[],
): boolean => warnings.every((warning) => confirmation?.warnings.includes(warning) === true);

/** Own every live Space composition and the one registry they all share. */
export function createOpenSpaces({
  backend,
  metaSpaceId,
  metaSpaceTitle,
  newId,
  history,
  fullscreen,
  presentations,
  reportObserverError,
  mounted,
  heldSpaceIds,
}: OpenSpacesOptions): OpenSpaces {
  const report: ObserverErrorReporter =
    reportObserverError ?? console.error.bind(console, 'Open Spaces observer failed');
  const registry = createSpaceSessionRegistry(backend, { reportObserverError: report });
  const pluginGate = createPluginGate();
  // Opening a Space is a working load, so it initializes a stored mapless
  // Space before anything composes against it (ADR 0079).
  const loadWorkingSpace = createWorkingSpaceLoader(backend, newId);
  const spaceResources = createSpaceResourceLifecycle({
    backend,
    registry,
    newId,
    reportObserverError: report,
  });
  const observable = createObservableState<OpenSpacesState>(
    {
      activeSpaceId: null,
      entries: [],
      composed: [],
      replacingImage: false,
      openedFrom: new Map(),
    },
    report,
  );
  // Exclusive work anywhere is the hold ADR 0126 sets on every composed Space:
  // it is published as `replacingImage`, withdrawing authoring and navigation
  // until the work settles (ADR 0142).
  pluginGate.subscribe(() => {
    const state = observable.getState();
    const replacingImage = pluginGate.exclusiveRunning();
    if (state.replacingImage !== replacingImage) observable.publish({ ...state, replacingImage });
  });
  const mountedEdits = createMountedEdits(report);
  const compositions = new Map<UUID, Promise<OpenSpace>>();
  const drawingHolds = new Map<UUID, number>();
  /**
   * How much of navigation is held: all of it by exclusive work anywhere
   * (ADR 0126), and leaving the Map by a source edit anywhere (ADR 0192),
   * whose draft would go with the drawing that holds it. One answer for the
   * open set and the browser location, so neither can let through what the
   * other holds.
   */
  const navigationHold = (): NavigationHold => {
    if (observable.getState().replacingImage) return 'all';
    return pluginGate.editingSource() ? 'leaving-map' : 'none';
  };
  const assertNavigationAvailable = (): void => {
    const hold = navigationHold();
    if (hold !== 'none' && holdsMove(hold, true)) throw new NavigationUnavailableError(hold);
  };
  /**
   * Entries that have been the canvas, not merely composed for an embed.
   *
   * A drawing holds a composition without listing or activating it. Enter is
   * the first canvas showing, so it still seeds from the Resource — held by
   * `packages/app/test/enter-space-resource.test.tsx`. A later Enter keeps the
   * live selection, which that file's already-open case holds.
   */
  const shownOnCanvas = new WeakSet<OpenSpace>();
  const openingFramingByEntry = new WeakMap<OpenSpace, SpaceResourceFraming>();
  const browserLocation = createBrowserLocation(history, {
    reportObserverError: report,
    openPath: async (pathname) => {
      await openPath(pathname);
    },
    navigationHold,
    recordSameMapTraversal: () => {
      ++activationRequest;
    },
    carriesSource: mounted,
  });

  /**
   * Hand the browser's location whichever composition is now on the canvas.
   *
   * Called after every publication that can change the active Space, and
   * comparing the composition rather than the Space Id: the same Space reopened
   * is a different entry, and the location has to follow the one that can
   * commit.
   */
  let followed: ComposedApp | null = null;
  const followActiveSpace = (): void => {
    const { activeSpaceId, entries } = observable.getState();
    const active = entries.find(({ id }) => id === activeSpaceId);
    // Exiting the last Space leaves nothing on the canvas, and holding the
    // composition it disposed would keep the whole graph behind that entry
    // alive and claim a Space is followed that is not.
    if (active === undefined) {
      followed = null;
      return;
    }
    if (active.app === followed) return;
    const switching = followed !== null;
    followed = active.app;
    if (switching) browserLocation.activate(active.app);
    else browserLocation.follow(active.app);
  };

  /**
   * Every activation request in the order it was made.
   *
   * Waiting for the Space being left to settle takes arbitrarily long, and the
   * author keeps choosing while it does. A request that returns to find a later
   * one recorded has been superseded: the Space it opened stays open, but
   * reinstating it on the canvas would undo the newer choice.
   */
  let activationRequest = 0;

  /**
   * The entries `exit` has retired.
   *
   * An activation captures its target and then waits arbitrarily long for the
   * Space being left. An exit completing inside that wait retires the session
   * and disposes the composition, so reinstating the target on the canvas would
   * hand the author a Space nothing can commit for. Identity is the test, not
   * the Space Id: the same Space reopened is a different entry and reinstating
   * *it* would be correct.
   */
  const retired = new WeakSet<OpenSpace>();

  /**
   * The numbers whose calls threw before activating.
   *
   * Recorded rather than simply subtracted, because two calls can give their
   * numbers back in either order. The earlier one cannot subtract while the
   * later is still outstanding — that later number is a real choice, and the
   * supersession stands. So when the later one is given back too, the number it
   * uncovers may itself be abandoned, and stepping back only one leaves the
   * count resting on a choice nobody made.
   */
  const abandoned = new Set<number>();

  /**
   * The exits that have begun and not yet settled, by Space.
   *
   * An exit waits arbitrarily long for its Space to become retirable, and both
   * caches still advertise the entry it is going to retire while it does. An
   * activation reading one of them inside that window would hand the author a
   * composition the exit is about to dispose and a session the registry is
   * about to release. So an activation that finds an exit underway waits it out
   * and takes the Space the exit leaves behind — the reloaded one, or this
   * same entry if the exit was refused.
   */
  const exiting = new Map<UUID, Promise<unknown>>();
  const unsavedDrafts = new Map<UUID, Set<() => boolean>>();
  const registerUnsavedDrafts = (spaceId: UUID, unsaved: () => boolean): (() => void) => {
    const probes = unsavedDrafts.get(spaceId) ?? new Set<() => boolean>();
    unsavedDrafts.set(spaceId, probes);
    probes.add(unsaved);
    return () => {
      probes.delete(unsaved);
      if (probes.size === 0 && unsavedDrafts.get(spaceId) === probes) unsavedDrafts.delete(spaceId);
    };
  };
  const holdsUnsavedDrafts = (spaceId: UUID): boolean =>
    [...(unsavedDrafts.get(spaceId) ?? [])].some((unsaved) => unsaved());

  /**
   * Number one activation intent.
   *
   * A call that throws before it activates has to give its number back. A
   * consumed number no activation will ever claim reads as a newer choice to
   * everything already waiting, so a legitimately pending activation declines
   * the canvas for a choice nobody made. Giving it back is only right while
   * nothing newer has been numbered — if something has, that is the real
   * supersession and the number stands, until that newer one is given back in
   * its turn and the two collapse together.
   */
  const beginActivation = () => {
    const request = ++activationRequest;
    return {
      request,
      abandon: () => {
        abandoned.add(request);
        while (abandoned.has(activationRequest)) {
          abandoned.delete(activationRequest);
          activationRequest -= 1;
        }
      },
    };
  };

  /**
   * Put an entry on the canvas, recording what it was entered from if it is new.
   *
   * `from` is spent only on the branch that adds the entry. A Space already in
   * the set is being returned to rather than entered, and rewriting its opener
   * would make the tree Open Spaces draws reshape itself under a reader who
   * was only moving around in it.
   */
  const include = (entry: OpenSpace, activeSpaceId: UUID, from: UUID | null): void => {
    const state = observable.getState();
    if (activeSpaceId === entry.id) shownOnCanvas.add(entry);
    if (state.entries.some(({ id }) => id === entry.id)) {
      if (state.activeSpaceId === activeSpaceId) return;
      observable.publish({ ...state, activeSpaceId });
      followActiveSpace();
      return;
    }
    // An opener has to name a Space that is open, and `from` was read before a
    // wait of arbitrary length. Two events can have happened to it since. The
    // crossing can have been made from this very Space, which is what `enter`
    // on the active Space reads back once that Space exits inside the wait.
    // And the Space crossed from can itself have exited, whose re-homing ran
    // over a record this entry was not in yet to be re-homed. Either way there
    // is nothing left to hang off, and an opener naming a Space that is gone
    // is the one action that takes this entry out of the list that is the only
    // way back to it. What the second case loses is the exited Space's own
    // opener, which its re-homing discarded before this runs, so a crossing
    // raced this way joins at the root rather than where it would have landed
    // unraced.
    const opener = from === entry.id || !state.composed.some(({ id }) => id === from) ? null : from;
    observable.publish({
      ...state,
      activeSpaceId,
      entries: [...state.entries, entry],
      openedFrom: new Map(state.openedFrom).set(entry.id, opener),
    });
    followActiveSpace();
  };

  const buildLoaded = ({ loaded }: ValidatedLoadedSpace, selection?: MapId): OpenSpace =>
    buildSession(registry.open(loaded), selection);

  const buildSession = (session: SpaceSession, selection?: MapId): OpenSpace => {
    const spaceId = session.getState().working.id;
    // Every identity and every observer failure in a composed Space comes from
    // the seams Open Spaces was given (ADR 0109). Leaving either off here lets
    // `composeApp` fall back to the ambient generator and to `console.error`,
    // which is the second, invisible source the one owner exists to prevent.
    const opened = {
      id: spaceId,
      session,
      app: composeApp({
        spaceSession: session,
        selection,
        newId,
        reportObserverError: report,
        spaceResources,
        presentations,
        fullscreen,
        mounted,
        pluginGate,
        heldSpaceIds,
        // The Notes window's address carries the query as every other address
        // the location writes does, `source` included only when Mounting.
        addressOf: browserLocation.href,
      }),
      spaceResources,
    };
    // An Edit is the session committing past the revision it was opened at.
    // The first working load of a mapless Space is the host's, made while it
    // answered the read this session opened from, so it is not one.
    // Once the page has reported, no Space need listen any longer.
    if (mounted === true && mountedEdits.getState() === 'quiet') {
      const openedAt = session.getState().acknowledgedRevision;
      const stopListening = session.subscribe(() => {
        if (mountedEdits.getState() !== 'quiet') {
          stopListening();
          return;
        }
        if (session.getState().acknowledgedRevision === openedAt) return;
        mountedEdits.edited();
        stopListening();
      });
    }
    session.subscribe(() => {
      const state = observable.getState();
      if (!state.composed.some((entry) => entry.session === session)) return;
      observable.publish({ ...state, entries: [...state.entries], composed: [...state.composed] });
    });
    const state = observable.getState();
    observable.publish({ ...state, composed: [...state.composed, opened] });
    return opened;
  };

  const composeValidated = async (
    validated: ValidatedLoadedSpace,
    selection?: MapId,
  ): Promise<OpenSpace> => {
    const { loaded } = validated;
    const spaceId = loaded.snapshot.id;
    await exiting.get(spaceId);
    const existing = compositions.get(spaceId);
    if (existing !== undefined) return existing;
    const opening = Promise.resolve().then(() => buildLoaded(validated, selection));
    compositions.set(spaceId, opening);
    void opening.catch(() => compositions.delete(spaceId));
    return opening;
  };

  const compose = async (spaceId: UUID, selection?: MapId): Promise<OpenSpace> => {
    await exiting.get(spaceId);
    const existing = compositions.get(spaceId);
    if (existing !== undefined) return existing;
    // A live session is already working, so it is what the Space opens on:
    // that is how a created Space no commit has stored yet is reached, such
    // as one whose recovery blocks another Space's save
    // (`blocked-save-retry.test.tsx`, 'names the blocking Space, reaches it…').
    const live = registry.session(spaceId);
    const opening =
      live === undefined
        ? loadWorkingSpace(spaceId).then((loaded) => {
            if (loaded === undefined)
              throw new Error(`The backend could not load space ${spaceId}`);
            return buildLoaded(validateLoadedSpace(loaded), selection);
          })
        : Promise.resolve().then(() => buildSession(live, selection));
    compositions.set(spaceId, opening);
    void opening.catch(() => compositions.delete(spaceId));
    return opening;
  };
  const activateAfterLeavingSettles = async (
    target: OpenSpace,
    request: number,
    from: UUID | null,
    firstDisplay?: FirstCanvasSeed,
  ): Promise<OpenSpace> => {
    try {
      const active = observable.getState().activeSpaceId;
      if (active !== null && active !== target.id) {
        await registry.waitUntilRetirable(active);
      }
      assertNavigationAvailable();
      if (retired.has(target)) {
        // The exit is the newer choice and has already taken this Space off the
        // canvas, so there is nothing to reinstate — and nothing to answer with
        // either, since the composition it names can no longer commit.
        throw new Error(`Space ${target.id} was exited while it was being activated`);
      }
      if (request !== activationRequest) {
        include(target, observable.getState().activeSpaceId ?? target.id, from);
        return target;
      }
      // First canvas showing is a fact about this entry after the waits, not
      // about whichever entry the Space Id named when the request was made —
      // compose may have produced a new one while an exit settled.
      const seedFrom =
        firstDisplay !== undefined && !shownOnCanvas.has(target) ? firstDisplay : undefined;
      // Seed before include publishes — `makes the Enter framing seed readable
      // on the activation that first shows an embedded Space` holds the order.
      if (seedFrom !== undefined) {
        if (seedFrom.framing !== undefined) openingFramingByEntry.set(target, seedFrom.framing);
        else openingFramingByEntry.delete(target);
      }
      include(target, target.id, from);
      if (seedFrom !== undefined) {
        if (seedFrom.selection !== undefined) target.app.navigation.selectMap(seedFrom.selection);
        if (seedFrom.graph !== undefined) target.app.navigation.activateGraph(seedFrom.graph);
      }
      return target;
    } catch (error) {
      await releaseUnheld(target);
      throw error;
    }
  };

  const activate = async (
    spaceId: UUID,
    selection: MapId | undefined,
    from: UUID | null,
    firstDisplay?: FirstCanvasSeed,
  ): Promise<OpenSpace> => {
    assertNavigationAvailable();
    // Numbered before the Space is loaded, not after: composition is itself a
    // wait, and a request made first must not be superseded by one made second
    // merely because the second Space was already in hand.
    const { request, abandon } = beginActivation();
    try {
      return await activateAfterLeavingSettles(
        await compose(spaceId, selection),
        request,
        from,
        firstDisplay,
      );
    } catch (error) {
      abandon();
      throw error;
    }
  };

  /** Open a Space directly, which is not a crossing and records no opener. */
  const open = (spaceId: UUID, selection?: MapId): Promise<OpenSpace> =>
    activate(spaceId, selection, null);

  /**
   * Enter a Space from the one on the canvas, which is the crossing the tree
   * Open Spaces draws is a picture of.
   *
   * The opener is read before the first await, because it is the Space the
   * reader was standing in when they pressed — not whichever Space the canvas
   * happens to hold once the load settles.
   */
  const enter = (
    spaceId: UUID,
    selection?: MapId,
    graph?: GraphId,
    framing?: SpaceResourceFraming,
    openerSpaceId?: UUID,
  ): Promise<OpenSpace> => {
    const firstDisplay: FirstCanvasSeed = {};
    if (selection !== undefined) firstDisplay.selection = selection;
    if (graph !== undefined) firstDisplay.graph = graph;
    if (framing !== undefined) firstDisplay.framing = framing;
    return activate(
      spaceId,
      undefined,
      openerSpaceId ?? observable.getState().activeSpaceId,
      firstDisplay,
    );
  };

  const dropHold = (spaceId: UUID): void => {
    const remaining = (drawingHolds.get(spaceId) ?? 1) - 1;
    if (remaining > 0) drawingHolds.set(spaceId, remaining);
    else drawingHolds.delete(spaceId);
  };

  const hold = async (spaceId: UUID): Promise<SpaceHold> => {
    drawingHolds.set(spaceId, (drawingHolds.get(spaceId) ?? 0) + 1);
    try {
      const entry = await compose(spaceId);
      let released = false;
      return {
        entry,
        release: async () => {
          if (released) return;
          released = true;
          dropHold(spaceId);
          await releaseUnheld(entry);
        },
      };
    } catch (error) {
      dropHold(spaceId);
      throw error;
    }
  };

  const openOnHeldMap = (pathname: string) => {
    if (navigationHold() !== 'leaving-map') return null;
    const { entries, activeSpaceId } = observable.getState();
    const opened = entries.find(({ id }) => id === activeSpaceId);
    if (opened === undefined) return null;
    const opening = sameMapOpening(opened.app, pathname);
    return opening === null ? null : { opened, opening };
  };

  const openPath: OpenSpaces['openPath'] = async (pathname) => {
    const staying = openOnHeldMap(pathname);
    if (staying !== null) {
      ++activationRequest;
      return staying;
    }
    assertNavigationAvailable();
    const { request, abandon } = beginActivation();
    try {
      return await openResolvedPath(pathname, request);
    } catch (error) {
      abandon();
      throw error;
    }
  };

  const openResolvedPath = async (
    pathname: string,
    request: number,
  ): ReturnType<OpenSpaces['openPath']> => {
    // Resolving an address is a working load, so it initializes a stored
    // mapless Space before the destination is read off it (ADR 0079).
    const resolution = await resolveProductDestination({ loadSpace: loadWorkingSpace }, pathname);
    if (resolution.kind === 'outside') throw new Error('The URL is outside product addressing.');
    if (resolution.kind === 'malformed') throw new Error('The product URL is malformed.');
    if (resolution.kind === 'unresolved') throw new Error('The product URL does not resolve.');
    const validated = validateLoadedSpace(resolution.loaded);
    const destination = destinationOpening(validated.space, resolution.destination);
    const target = await composeValidated(validated, destination.selection);
    // A source edit can begin while the address resolves. A current opening
    // still allowed on that Map should not have to activate a Space again.
    if (request === activationRequest) {
      const staying = openOnHeldMap(pathname);
      if (staying !== null) return staying;
    }
    const opened = await activateAfterLeavingSettles(
      target,
      request,
      // An address is not a crossing: a Space reached by URL hangs off nothing,
      // whatever happened to be on the canvas when the location changed.
      null,
    );
    // A Space already open keeps the selection it is being worked in, so the
    // URL's is only a proposal. Report the one that holds: a caller opening the
    // named Graph does so against the selected Map, and the two disagreeing
    // is how a Graph lands on a Map nobody named.
    const selection = opened.app.navigation.getState().selectedMapId;
    const opening: DestinationOpening =
      selection === destination.selection ? destination : { ...destination, selection };
    return { opened, opening };
  };

  const switchTo = async (spaceId: UUID): Promise<OpenSpace> => {
    const { entries, activeSpaceId } = observable.getState();
    const target = entries.find(({ id }) => id === spaceId);
    if (navigationHold() === 'leaving-map' && target !== undefined && spaceId === activeSpaceId) {
      return target;
    }
    assertNavigationAvailable();
    if (target === undefined) throw new Error(`Space ${spaceId} is not open`);
    const { request, abandon } = beginActivation();
    try {
      // `entries` still advertises a Space an exit is waiting to retire, so
      // this entry is only the target while nothing is exiting it. `compose`
      // waits that exit out and answers whatever it leaves behind.
      const entry = exiting.has(spaceId) ? await compose(spaceId) : target;
      // No opener either way, but for two different reasons. A Space still
      // open is being returned to, and `include` would not rewrite what it
      // joined with. A Space an exit has already taken is a new entry, and
      // choosing it from the list is not a crossing — so it joins at the root
      // rather than recovering the opener the exit re-homed away.
      return await activateAfterLeavingSettles(entry, request, null);
    } catch (error) {
      abandon();
      throw error;
    }
  };

  const disposeComposition = (target: OpenSpace): void => {
    const spaceId = target.id;
    target.app.dispose();
    retired.add(target);
    compositions.delete(spaceId);

    const state = observable.getState();
    const composed = state.composed.filter((entry) => entry !== target);
    observable.publish({ ...state, composed });
  };

  const releaseUnheld = async (target: OpenSpace): Promise<void> => {
    for (;;) {
      const state = observable.getState();
      if (drawingHolds.has(target.id) || state.entries.includes(target) || retired.has(target))
        return;
      await registry.waitUntilRetirable(target.id);
      if (drawingHolds.has(target.id) || observable.getState().entries.includes(target)) return;
      // Its recovery is offered only while its session is registered.
      if (needsRecovery(target.session)) {
        await recovered(target.session);
        continue;
      }
      if (registry.release(target.id)) {
        disposeComposition(target);
        return;
      }
    }
  };

  const retireOpenSpace = async (
    spaceId: UUID,
    target: OpenSpace,
    confirmation?: ExitConfirmation,
  ): Promise<ExitSpaceResult> => {
    assertNavigationAvailable();
    // Waiting and retiring cannot be one step: a coordination can raise the
    // barrier in the microtask between them, which makes this Space one of its
    // participants again. So the wait, the reading it justifies and the
    // retirement are one attempt, repeated until the retirement holds.
    for (;;) {
      await registry.waitUntilRetirable(spaceId);
      assertNavigationAvailable();
      const persistence = target.session.getState().persistence;
      // A blocked recovery offers Retry, so its Edits are still recoverable
      // here and exiting would abandon them, as it would a retryable failure.
      if (canRetry(persistence)) {
        return {
          kind: 'refused',
          refusal: { code: 'persistence-recovery-required', recovery: 'retry' },
        };
      }
      if (persistence.kind === 'conflicted') {
        return {
          kind: 'refused',
          refusal: { code: 'persistence-recovery-required', recovery: 'resolve-conflict' },
        };
      }
      // A permanent rejection and an aggregate refusal that
      // no recovery attempt has blocked warn the same way here: both leave
      // nothing stored to lose by leaving, and both recover only through a
      // further Edit rather than through this Space's own persistence surface,
      // so exiting is the same choice either way.
      const warnings = exitWarnings(persistence, holdsUnsavedDrafts(spaceId));
      if (!confirmsEvery(confirmation, warnings)) return { kind: 'warning', warnings };
      // The registry stops owning this session here, so anything still driving
      // it would be a writer outside the one owner.
      if (drawingHolds.has(spaceId) || registry.release(spaceId)) break;
    }
    const state = observable.getState();
    const entries = state.entries.filter(({ id }) => id !== spaceId);
    const activeSpaceId =
      state.activeSpaceId === spaceId ? (entries[0]?.id ?? null) : state.activeSpaceId;
    // **The Spaces entered from this one are re-homed onto its own opener**, so
    // the record stays total over `entries` and the tree Open Spaces draws
    // stays a tree. Eagerly, because the lazy alternative — walk up to the
    // nearest still-open ancestor when the tree is drawn — cannot work: this
    // entry is about to be gone and its own opener with it, so there is no
    // chain left to follow. Without this, a Space entered from one that later
    // exits is still open and no longer anywhere in the list that is the only
    // way back to it.
    const openedFrom = new Map(state.openedFrom);
    const inherited = openedFrom.get(spaceId) ?? null;
    openedFrom.delete(spaceId);
    for (const [entryId, opener] of openedFrom) {
      if (opener === spaceId) openedFrom.set(entryId, inherited);
    }
    observable.publish({ ...state, activeSpaceId, entries, openedFrom });
    if (!drawingHolds.has(spaceId)) disposeComposition(target);
    followActiveSpace();
    return { kind: 'exited' };
  };

  const exit = async (spaceId: UUID, confirmation?: ExitConfirmation): Promise<ExitSpaceResult> => {
    if (spaceId === metaSpaceId) {
      return { kind: 'refused', refusal: { code: 'meta-space-permanent' } };
    }
    const target = observable.getState().entries.find(({ id }) => id === spaceId);
    if (target === undefined) throw new Error(`Space ${spaceId} is not open`);
    const exited = retireOpenSpace(spaceId, target, confirmation);
    // Recorded before the first wait, because the window an activation has to
    // see is the whole of it — and recorded as a settlement rather than an
    // outcome, since an exit that threw has still stopped standing in the way.
    const settled = exited.catch(() => undefined);
    exiting.set(spaceId, settled);
    try {
      return await exited;
    } finally {
      if (exiting.get(spaceId) === settled) exiting.delete(spaceId);
    }
  };

  /**
   * `listing()`'s memo: recomputed only when {@link observable}'s state is a
   * new object, which is exactly when publication last ran (`getState`
   * answers the same reference between publications — `observable-state.ts`).
   */
  let listingCache: {
    readonly state: OpenSpacesState;
    readonly rows: readonly ListingRow[];
  } | null = null;

  const listing = (): readonly ListingRow[] => {
    const state = observable.getState();
    if (listingCache !== null && listingCache.state === state) return listingCache.rows;
    const rows = buildListing(state, metaSpaceId, metaSpaceTitle);
    listingCache = { state, rows };
    return rows;
  };

  const opener = (spaceId: UUID): NamedSpace | null => {
    const state = observable.getState();
    const openerId = state.openedFrom.get(spaceId) ?? null;
    if (openerId === null) return null;
    const entry = state.composed.find((candidate) => candidate.id === openerId);
    return entry === undefined
      ? null
      : { spaceId: openerId, title: entry.session.getState().working.document.title };
  };

  const select = async (spaceId: UUID): Promise<SelectSpaceResult> => {
    if (observable.getState().entries.some((entry) => entry.id === spaceId)) {
      const switched = await switchTo(spaceId);
      return { kind: 'switched', title: switched.session.getState().working.document.title };
    }
    const state = observable.getState();
    const isDrawnOpener =
      state.composed.some((entry) => entry.id === spaceId) &&
      [...state.openedFrom.values()].includes(spaceId);
    if (spaceId !== metaSpaceId && !isDrawnOpener)
      return { kind: 'refused', code: 'space-not-open' };
    // Returning to a drawn Opener and choosing closed Meta are direct opens,
    // preserving any held composition without recording another crossing.
    const opened = await open(spaceId);
    return { kind: 'opened', title: opened.session.getState().working.document.title };
  };

  return {
    metaSpaceId,
    pluginGate,
    listing,
    opener,
    select,
    getState: observable.getState,
    subscribe: observable.subscribe,
    entry: (spaceId) => observable.getState().composed.find(({ id }) => id === spaceId),
    open,
    hold,
    waitForPersistence: async (spaceId) => {
      await registry.waitUntilRetirable(spaceId);
      return registry.session(spaceId)?.getState().persistence.kind === 'settled';
    },
    openPath,
    enter,
    openingFraming: (entry) => openingFramingByEntry.get(entry),
    switchTo,
    exit,
    registerUnsavedDrafts,
    spaceResources,
    mountedEdits,
    browserLocation,
  };
}
