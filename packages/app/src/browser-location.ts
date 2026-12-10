import type { ResourceId, GraphId, MapId } from '@project/core';
import { productDestinationPath, type ProductDestination } from '@project/http';
import { createObservableState, type ObserverErrorReporter } from '@project/persistence';
import type { ComposedApp } from './compose-app';
import {
  destinationRestoration,
  destinationSync,
  samePosition,
  type AddressedPosition,
} from './destination-coordination';
import type { DestinationOpening } from './destination-opening';
import { resolveMap } from './map-resolution';
import { navigationAddress } from './navigation';
import { carriedAddress } from './source-parameter';

/**
 * The whole of what this application asks a browser for.
 *
 * Five members and no more: two reads, two writes and the one event. Injected
 * at composition and **required with no default** — the same rule ADR 0109
 * applies to `newId`, and for the same reason. A default would reinstate the
 * ambient `window` behind the owner's back, and the module would then be
 * reachable only by mounting a DOM.
 *
 * `href` answers the whole current location rather than the path alone, because
 * Copy link resolves a product path against it into an absolute URL.
 */
export interface HistoryApi {
  readonly pathname: () => string;
  readonly href: () => string;
  readonly push: (path: string) => void;
  readonly replace: (path: string) => void;
  readonly onPopState: (listener: () => PopStateAnswer) => () => void;
}

/**
 * Whether a traversal the browser has made is kept.
 *
 * `false` holds the entry the traversal left: the adapter returns the browser
 * to it and keeps both entries. A promise answers later, for a destination that
 * has to be opened before it is known to be reachable; the adapter holds on a
 * late `false` only while it has kept no later traversal and written no entry
 * since. A later traversal it held does not count: the late `false` returns the
 * browser to the entry the earlier traversal left, even mid-way through that
 * later traversal's return.
 */
export type PopStateAnswer = undefined | false | Promise<undefined | false>;

/**
 * How much of navigation is held, application-wide.
 *
 * - `all`: some composed Space runs exclusive work, as an image replacement
 *   does (ADR 0126). Every move is held.
 * - `leaving-map`: a source edit's Claim is held (ADR 0192). Every move that
 *   would take the canvas off its Map is held, so the edit's draft is not
 *   dropped with its drawing; a Graph of that Map stays live.
 */
export type NavigationHold = 'none' | 'leaving-map' | 'all';

/** Whether `hold` refuses a move, given whether the move would take the canvas off its Map. */
export const holdsMove = (hold: NavigationHold, leavesMap: boolean): boolean =>
  hold === 'all' || (hold === 'leaving-map' && leavesMap);

/** Navigation refused because it is held: by exclusive work, or by a source edit. */
export class NavigationUnavailableError extends Error {
  constructor(hold: Exclude<NavigationHold, 'none'> = 'all') {
    super(
      hold === 'all'
        ? 'Navigation is unavailable while an image replacement is pending.'
        : 'Finish the edit in progress to leave this Map.',
    );
    this.name = 'NavigationUnavailableError';
  }
}

/**
 * What the browser location tells the application, and the whole of it.
 *
 * The position this module last decided about is deliberately **not** here: a
 * reader of it could decide about that position a second time, which is exactly
 * what the private bookkeeping exists to prevent.
 */
export interface BrowserLocationState {
  /** The Resource the location names, or `null` once a deliberate move leaves it. */
  readonly addressedResourceId: ResourceId | null;
  /** Whether the location the reader arrived at failed to resolve. */
  readonly destinationNotFound: boolean;
}

/** The one module between the application's position and the browser's location. */
export interface BrowserLocation {
  readonly getState: () => BrowserLocationState;
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * The one Space the location now names.
   *
   * There is one browser location and one history stack, so this module follows
   * exactly one composition at a time.
   */
  readonly follow: (app: ComposedApp) => void;
  /** A deliberate switch between already composed Spaces updates the address. */
  readonly activate: (app: ComposedApp) => void;
  readonly chooseMap: (mapId: MapId) => void;
  readonly activateGraph: (graphId: GraphId) => void;
  /** The absolute URL of a destination, for the clipboard to carry. */
  readonly href: (destination: ProductDestination) => string;
  /**
   * Report that the location the reader arrived at names nothing, and that the
   * followed Space was opened in its place (ADR 0130).
   *
   * A host with a server answers such an address itself; a static host answers
   * every path with the application, so a mounted startup opens the Meta
   * Space and reports the arrival here, leaving the address as it was. The
   * report is answered by the reader's first move, as a traversal's is.
   */
  readonly reportArrivalNotFound: () => void;
  readonly dispose: () => void;
}

/** What a browser location is composed with besides the history it drives. */
export interface BrowserLocationOptions {
  /**
   * How much of navigation is held: by every composed Space's image
   * replacement and source edit, not only the followed one's. Required, so no
   * composition can forget the hold.
   */
  readonly navigationHold: () => NavigationHold;
  /**
   * Opens the Space a traversed pathname names before it is restored. Absent,
   * a traversal restores against the followed Space alone.
   */
  readonly openPath?: (pathname: string) => Promise<void>;
  readonly reportObserverError?: ObserverErrorReporter;
  /**
   * Whether the session is Mounting (ADR 0130), so that every product path
   * written carries the current location's `source` beside the rest of its
   * query. Absent, it is not, and a stray `source` on a server session's page
   * is not carried on.
   */
  readonly carriesSource?: boolean | undefined;
}

/**
 * Own the browser's location for whichever Space is on the canvas (ADR 0081).
 *
 * Navigation answers where the reader is and never learns what a URL is; this
 * asks what the browser should do about that position, and does it. The seam
 * it takes is a five-member interface rather than `window`, so every rule
 * below is reachable without mounting a React tree.
 */
export function createBrowserLocation(
  history: HistoryApi,
  {
    navigationHold,
    openPath,
    reportObserverError = (error) => console.error('Browser location observer failed', error),
    carriesSource = false,
  }: BrowserLocationOptions,
): BrowserLocation {
  const sourceCarry = carriesSource ? 'keep' : 'drop';
  let followed: ComposedApp | null = null;
  let unfollow: (() => void) | null = null;
  let addressedResourceId: ResourceId | null = null;
  let destinationNotFound = false;
  /**
   * The position the browser was last told about.
   *
   * Private, and with no reader outside the sync below: publishing it would let
   * a caller decide about a position this has already decided about, which is
   * what makes a redundant notification — StrictMode's second invocation
   * included — write nothing at all. `null` only before the first `follow`.
   */
  let syncedPosition: AddressedPosition | null = null;
  /**
   * Whether the location the reader is on failed to resolve, as the sync last
   * saw it.
   *
   * The decision reads the location, which nothing else can depend on, so this
   * is the one signal that the location moved somewhere the position does not
   * name. Clearing the report is what asks for the stale location to be
   * corrected, which is why it is read here as much as the address is.
   */
  let syncedUnresolved = false;

  const observable = createObservableState<BrowserLocationState>(
    { addressedResourceId, destinationNotFound },
    reportObserverError,
  );

  const publish = (): void => {
    const published = observable.getState();
    if (
      published.addressedResourceId === addressedResourceId &&
      published.destinationNotFound === destinationNotFound
    ) {
      return;
    }
    observable.publish({ addressedResourceId, destinationNotFound });
  };

  /**
   * A destination's product path, with the current location's query carried
   * after it. Its `source` is carried only in a Mounting session (ADR 0130).
   * Destinations resolve the pathname alone, so carrying it changes no
   * decision ("survives a browser traversal, which resolves the path alone").
   */
  const addressOf = (destination: ProductDestination): string =>
    carriedAddress(productDestinationPath(destination), history.href(), sourceCarry);

  const positionOf = (app: ComposedApp): AddressedPosition => ({
    ...navigationAddress(app.navigation.getState()),
    addressedResourceId,
  });

  /**
   * The one place a position becomes a browser history entry (ADR 0081).
   *
   * It decides exactly once per position: a position it has already decided
   * about is skipped, and the decision then reads the current location rather
   * than tracking whether it wrote it, so after Back the location already opens
   * the restored position and the answer is `none`.
   */
  const sync = (): void => {
    const app = followed;
    const previous = syncedPosition;
    if (app === null || previous === null) return;
    const position = positionOf(app);
    const moved = !samePosition(previous, position);
    if (!moved && syncedUnresolved === destinationNotFound) return;
    syncedUnresolved = destinationNotFound;
    // A location this Space could not resolve is the reader's *arrival*, and
    // only that. It is reported rather than corrected, because rewriting it on
    // arrival would take the entry they navigated to — but the report is
    // answered the moment the position moves, whether the move came from a
    // choice or from presenting, and holding it past that would strand every
    // move after it behind a path that 404s on reload and is what Copy link
    // copies. So the guard holds the arrival and nothing after it.
    if (destinationNotFound && !moved) return;
    syncedPosition = position;
    const decision = destinationSync({
      space: app.currentSpace(),
      snapshot: app.authoring.getState().session.working,
      pathname: history.pathname(),
      position,
      synced: previous,
    });
    if (decision.kind === 'none') return;
    // Writing the location is what clears the report, rather than a second
    // resource every caller has to remember.
    destinationNotFound = false;
    syncedUnresolved = false;
    const path = addressOf(decision.destination);
    if (decision.kind === 'push') history.push(path);
    else history.replace(path);
  };

  /**
   * Decide about the result of an operation, and tell subscribers.
   *
   * Every operation below writes the whole of its own state *before* it moves a
   * collaborator, so a notification a collaborator raises part-way through
   * already sees the settled position and reaches the same decision this does. The
   * second decision is then a no-op: `sync` skips a position it has recorded
   * and `publish` skips a state that has not changed. That ordering is the
   * functional-core rule the repository already asks for, and it is what makes
   * a window around each operation unnecessary.
   */
  const settle = (): void => {
    sync();
    publish();
  };

  /**
   * Open the complete application state a destination names.
   *
   * One decision resolved from one Space, applied in an order that cannot leave
   * the two collaborators disagreeing: both steps that may refuse the selection
   * run first — the resolve here and Navigation's own — and the render adapter
   * update is a plain store write that cannot fail and carries no geometry of
   * its own to disagree with either.
   *
   * Private, because arriving is not a capability a surface spends: both the
   * reader's Back and their Map choice are arrivals, and a third caller
   * would be a third answer to "what does this destination open".
   */
  const arriveAt = (opening: DestinationOpening): void => {
    const app = followed;
    if (app === null) return;
    // Choosing a destination is what answers a failed restoration, and it
    // answers it whether or not the choice moves the address — so this
    // belongs to the choice rather than to the history entry it may not earn.
    destinationNotFound = false;
    // Resolved for the throw alone: a selection that does not resolve must
    // leave Navigation untouched rather than moving it to a Map this
    // function is about to fail on.
    resolveMap(app.currentSpace(), opening.selection);
    const changesMap = app.navigation.getState().selectedMapId !== opening.selection;
    if (opening.graphId === null) app.navigation.selectMap(opening.selection);
    else if (opening.presentationResourceId === null) {
      app.navigation.openGraph(opening.selection, opening.graphId);
    } else {
      app.navigation.openPresentation(
        opening.selection,
        opening.graphId,
        opening.presentationResourceId,
      );
    }
    // A current row can be chosen again. Its UUID is already the Navigation
    // value, so no Map dependency will change and no placement effect will
    // rerun; clearing the published projection here would strand the canvas in
    // its pending state. Navigation still receives the choice so it can apply
    // its own same-Map semantics.
    if (!changesMap) return;
    app.adapter.getState().selectMap();
  };

  /** Whether a move is held now, given whether it would leave the Map. */
  const holds = (leavesMap: boolean): boolean => holdsMove(navigationHold(), leavesMap);

  /**
   * A move the reader made: it clears the addressed Resource and answers the report.
   *
   * Shared rather than written out per operation, because the two that make one
   * — choosing a Map row and activating a Graph — differed only in that one
   * of them got the report clear transitively and the other hand-rolled it.
   * What they still differ in is the render adapter, and that difference is the
   * point: activating a Graph does not change the Map, so it must not clear
   * the published projection.
   */
  const deliberateMove = (move: () => void, leavesMap: boolean): void => {
    if (holds(leavesMap)) return;
    addressedResourceId = null;
    destinationNotFound = false;
    move();
    settle();
  };

  /**
   * Choosing a Map row, including the row already current.
   *
   * The repeated choice is not a no-op and must not be skipped:
   * `navigation.selectMap` publishes `mode: 'overview'`, so choosing the
   * current row is how an author leaves a presentation. Whether that earns a
   * history entry is not asked here at all — the position it produces is what
   * the sync decides from (ADR 0081).
   */
  const chooseMap = (mapId: MapId): void => {
    deliberateMove(() => {
      arriveAt({
        selection: mapId,
        graphId: null,
        presentationResourceId: null,
        resourceId: null,
      });
    }, followed?.navigation.getState().selectedMapId !== mapId);
  };

  /**
   * Same rule as {@link chooseMap}, for the same reason: activating the
   * Graph that is already active publishes `mode: 'overview'`, which is how the
   * Graph row leaves a presentation, so the call may not be skipped.
   */
  const activateGraph = (graphId: GraphId): void => {
    const app = followed;
    if (app === null) return;
    deliberateMove(() => app.navigation.activateGraph(graphId), false);
  };

  const restoreFollowed = (): void => {
    const app = followed;
    if (app === null) return;
    const restoration = destinationRestoration(
      app.currentSpace(),
      app.authoring.getState().session.working,
      history.pathname(),
    );
    if (restoration.kind !== 'opening') {
      destinationNotFound = restoration.kind === 'not-found';
      settle();
      return;
    }
    // Before `arriveAt`, not after: the Resource is known the moment the
    // restoration resolves, and moving Navigation first would notify against a
    // position carrying the Resource the reader is leaving.
    addressedResourceId = restoration.opening.resourceId;
    destinationNotFound = false;
    arriveAt(restoration.opening);
    settle();
  };

  /**
   * Whether the location the browser moved to keeps the canvas on its Map,
   * unpresented: the one traversal a source edit leaves live (ADR 0192).
   * Another Map, another Space, a presentation, which would cover the edit,
   * and an address that names nothing here all leave it.
   */
  const staysOnMap = (): boolean => {
    const app = followed;
    if (app === null) return false;
    const restoration = destinationRestoration(
      app.currentSpace(),
      app.authoring.getState().session.working,
      history.pathname(),
    );
    return (
      restoration.kind === 'opening' &&
      restoration.opening.presentationResourceId === null &&
      restoration.opening.selection === app.navigation.getState().selectedMapId
    );
  };

  let restorationRequest = 0;
  const restore = (): PopStateAnswer => {
    // Whether the traversal is held as navigation stands now.
    const held = (): boolean => holds(!staysOnMap());
    if (held()) return false;
    if (navigationHold() === 'leaving-map') {
      // The followed Space already shows this Map, so there is nothing to
      // open, and opening is itself held.
      restorationRequest += 1;
      restoreFollowed();
      return undefined;
    }
    if (openPath === undefined) {
      restoreFollowed();
      return undefined;
    }
    const request = ++restorationRequest;
    const pathname = history.pathname();
    const current = (): boolean =>
      request === restorationRequest && history.pathname() === pathname;
    // The lock is read again once the destination has opened, because a
    // replacement can begin while it is being resolved. Either way the reader
    // stays where they were, on the entry they left, rather than on a location
    // the canvas does not show.
    const opened = async (): Promise<undefined | false> => {
      try {
        await openPath(pathname);
      } catch (error) {
        // A refusal is answered while this is the latest restoration, wherever
        // the browser is: a later traversal held at once issues no request and
        // may have the browser elsewhere until its rewind arrives, and the
        // adapter is what knows whether anything else has moved it since.
        if (error instanceof NavigationUnavailableError) {
          return request === restorationRequest ? false : undefined;
        }
        if (!current()) return undefined;
        // One rejection refuses two different resources, and only one of them is a
        // destination that failed to resolve. A location outside product
        // addressing refuses to open because it is not an address of ours: the
        // application did not write it and it names no position to be wrong
        // about, so it is left alone here exactly as {@link restoreFollowed}
        // leaves the `ignored` it classifies the same pathname as.
        const app = followed;
        if (
          app !== null &&
          destinationRestoration(
            app.currentSpace(),
            app.authoring.getState().session.working,
            pathname,
          ).kind === 'ignored'
        ) {
          return undefined;
        }
        destinationNotFound = true;
        publish();
        return undefined;
      }
      if (!current()) return undefined;
      if (held()) return false;
      restoreFollowed();
      return undefined;
    };
    return opened();
  };
  const releasePopState = history.onPopState(restore);

  /**
   * Begin following one composition, deciding nothing.
   *
   * The position recorded here is the one the application is already at, which
   * is what makes following decide nothing at all: startup read the location
   * once and composed from it, so correcting the location here could only undo
   * a Back the reader took before this listener existed. The addressed Resource is
   * read off that same location rather than carried in — it is a fact about the
   * location and the Space now shown, not about a mounted component's lifetime.
   */
  const follow = (app: ComposedApp): void => {
    if (followed === app) return;
    unfollow?.();
    followed = app;
    const restoration = destinationRestoration(
      app.currentSpace(),
      app.authoring.getState().session.working,
      history.pathname(),
    );
    addressedResourceId = restoration.kind === 'opening' ? restoration.opening.resourceId : null;
    destinationNotFound = false;
    syncedUnresolved = false;
    syncedPosition = positionOf(app);
    unfollow = app.authoring.subscribe(settle);
    publish();
  };

  return {
    getState: observable.getState,
    subscribe: observable.subscribe,
    follow,
    activate: (app) => {
      const previous = syncedPosition;
      follow(app);
      // Back and Forward have already moved the browser. Restore that complete
      // destination before deriving a write from the arriving Space's retained
      // Navigation, which may still name a different Map or Graph.
      const restoration = destinationRestoration(
        app.currentSpace(),
        app.authoring.getState().session.working,
        history.pathname(),
      );
      if (restoration.kind === 'opening') {
        restoreFollowed();
        return;
      }
      if (previous !== null) {
        syncedPosition = previous;
        settle();
      }
    },
    chooseMap,
    activateGraph,
    href: (destination) => new URL(addressOf(destination), history.href()).href,
    reportArrivalNotFound: () => {
      destinationNotFound = true;
      publish();
    },
    dispose: () => {
      restorationRequest += 1;
      releasePopState();
      unfollow?.();
      unfollow = null;
      followed = null;
      observable.clearSubscribers();
    },
  };
}
