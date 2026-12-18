import { shortTitle, type MapId } from '@project/core';
import {
  beginExclusive,
  chainFor,
  claim as claimIn,
  editOpenOn,
  endExclusive,
  holds,
  NO_CLAIMS,
  release as releaseIn,
  replace,
  unmount as unmountIn,
  type ClaimChain,
  type DrawingKey,
  type Embedding,
} from './claim-chain';
import { selectedIn, settleEdits, type EndedEdit } from './source-edits';

/**
 * The application's one Claim chain and exclusive gate (ADR 0142, ADR 0126),
 * the thin shell over `claim-chain.ts`. Every composed Space's plugin surfaces
 * share it: a Claim held by one chain answers `undefined` to every other, and
 * exclusive work anywhere withdraws every surface's commits, which each commit
 * asks when it is called (`plugin-commits.ts`).
 */

/** A Claim a surface holds, as the host hands it out; `own` is built per run. */
export interface HostClaim<Own> {
  /** Let the Claim go: at once, or as soon as nothing runs inside it (`claim-chain.ts`). */
  release(): void;
  exclusively<T>(work: (own: Own) => Promise<T>): Promise<T | 'busy'>;
}

export interface PluginGate {
  /** Which open tab needs a drawing on this Map, or any Map for Delete from Space. */
  readonly protectedBy: (ids: readonly string[], mapId?: MapId) => string | undefined;
  readonly getState: () => ClaimChain;
  readonly subscribe: (listener: () => void) => () => void;
  /** Whether exclusive work runs anywhere, which withdraws every surface's commits. */
  readonly exclusiveRunning: () => boolean;
  /**
   * Whether an Edit made now is withdrawn: exclusive work runs, and the Edit
   * is not that work's own (`admit`). Every composed Space's Authoring asks
   * it at `complete`, so nothing changes the Space around the work.
   */
  readonly withdraws: () => boolean;
  /** Run `edit`, synchronously, as the running exclusive work's own. */
  readonly admit: <T>(edit: () => T) => T;
  /**
   * Claim for the drawing at the end of `embedding`, or `undefined` when the
   * chain refuses. A Claim taken to edit while a source edit is selected parks
   * that edit, with any Claim nested inside it, and takes the Claim in its
   * place (ADR 0193), unless another drawing of the Resource has an edit open.
   * `own` builds the commits exclusive work may use, live while `live()` is.
   */
  readonly claim: <Own>(
    embedding: Embedding,
    own: (live: () => boolean) => Own,
    sourceEdit?: true,
  ) => HostClaim<Own> | undefined;
  /**
   * The source edits open, selected or parked, in the order they began: each
   * drawing whose Claim was taken to edit, until its Claim is released or
   * unmounted, however long release waits. The same value while they are
   * unchanged.
   */
  readonly sourceEdits: () => ReadonlyMap<DrawingKey, true>;
  /**
   * Whether a source edit is open anywhere, selected or parked: some drawing
   * took its Claim to edit (ADR 0192, ADR 0193). The open set and the browser
   * location hold leaving the Map on it (`packages/app/test/open-spaces.test.tsx`, `holds
   * Entering, switching and Exit during a source edit`;
   * `packages/app/test/browser-location.test.ts`, `holds leaving the Map
   * during a source edit and keeps Graphs live`), and Availability withdraws
   * Full View (`packages/app/test/authoring-availability.test.ts`, `withdraws
   * what a source edit whose Claim is held takes away`).
   */
  readonly editingSource: () => boolean;
  /**
   * Select a parked source edit (ADR 0193): park the selected one and give
   * the drawing's whole chain back its Claims, in one step. False where the
   * drawing holds no parked edit, or exclusive work runs.
   */
  readonly select: (drawing: DrawingKey) => boolean;
  /** The chains of the parked source edits, which hold no Claim until selected. */
  readonly parked: () => readonly ClaimChain[];
  /** The drawing is gone: its Claim and every Claim inside it are released. */
  readonly unmount: (drawing: DrawingKey) => void;
  /**
   * The drawings whose Claim is passed to a Map embedding, which authors that
   * Map in place under it. Such a Claim is held for the Map's authoring, not
   * for running work in the plugin's own rect, so it withdraws nothing a
   * plugin's edit does (`canvas-resource-authoring.ts`).
   */
  readonly lent: () => ReadonlySet<DrawingKey>;
  /** This drawing's Claim is passed to a Map embedding until the answer is called. */
  readonly lend: (drawing: DrawingKey) => () => void;
}

/**
 * Whether a drawing of this Resource embeds a drawing that took its Claim to
 * edit: an Open Space Resource whose Map draws a source edit. Closing it would
 * unmount the edit's drawing and drop the draft (ADR 0193), so its surface
 * offers no Map content commit (`packages/app/test/plugin-host.test.ts`,
 * `offers a Space Resource no Close while a source edit runs in the Map it
 * draws`).
 */
export function embedsEditor(
  chain: ClaimChain,
  sourceEdits: ReadonlyMap<DrawingKey, true>,
  resource: string,
): boolean {
  return chain.holders.some((embedding) => {
    const drawing = embedding.at(-1);
    return (
      drawing !== undefined &&
      sourceEdits.has(drawing.key) &&
      embedding.slice(0, -1).some((outer) => outer.resource === resource)
    );
  });
}

/** The tab name of a source edit whose drawing names no Title. */
export const UNTITLED = 'Untitled';

/**
 * A source edit's tab named by short Titles, as a sentence quotes it: its own
 * and, where one draws it, its Space Resource's (UI-99). `namedWithin` in
 * `source-edit-drawer.ts` names the tab by names, without the ellipsis.
 */
export const shortTabName = (within: string | undefined, short: string): string =>
  within === undefined ? short : `${shortTitle(within)} / ${short}`;

export function createPluginGate(): PluginGate {
  let chain: ClaimChain = NO_CLAIMS;
  /** Each parked source edit's chain, by its drawing, which holds no Claim (ADR 0193). */
  let parkedChains: ReadonlyMap<DrawingKey, ClaimChain> = new Map();
  let parkedList: readonly ClaimChain[] = [];
  /** Each chain left by an edit that ended, whose Claims wait to return (`source-edits.ts`). */
  let suspended: readonly ClaimChain[] = [];
  /** The selected edit that ended during the exclusive work running now (`source-edits.ts`). */
  let ended: EndedEdit | null = null;
  /**
   * The one exclusive run whose commits are live. It ends whichever way the
   * chain's exclusive work ends — the work settling, or its surface unmounting
   * — so a run whose surface has gone never commits again, even after that
   * surface claims and runs anew.
   */
  let liveRun: object | null = null;
  let admitting = 0;
  const lentCounts = new Map<DrawingKey, number>();
  let lentDrawings: ReadonlySet<DrawingKey> = new Set();
  let editing: ReadonlyMap<DrawingKey, true> = new Map();
  const listeners = new Set<() => void>();
  const changeLent = (drawing: DrawingKey, by: 1 | -1): void => {
    const count = (lentCounts.get(drawing) ?? 0) + by;
    if (count > 0) lentCounts.set(drawing, count);
    else lentCounts.delete(drawing);
    const next = new Set(lentCounts.keys());
    if (next.size === lentDrawings.size && [...next].every((each) => lentDrawings.has(each)))
      return;
    lentDrawings = next;
    for (const listener of [...listeners]) listener();
  };
  /**
   * Install the next chain, parked chains and suspended chains, as `settleEdits` settles them
   * (`source-edits.ts`), and tell every listener.
   */
  const install = (
    next: ClaimChain,
    nextParked: ReadonlyMap<DrawingKey, ClaimChain> = parkedChains,
    nextSuspended: readonly ClaimChain[] = suspended,
  ): void => {
    if (next === chain && nextParked === parkedChains && nextSuspended === suspended) return;
    const settled = settleEdits(
      { chain, parked: parkedChains, edits: editing, suspended, ended },
      next,
      nextParked,
      nextSuspended,
    );
    chain = settled.chain;
    suspended = settled.suspended;
    ended = settled.ended;
    if (settled.parked !== parkedChains) {
      parkedChains = settled.parked;
      parkedList = [...settled.parked.values()];
    }
    editing = settled.edits;
    if (chain.exclusive === null) liveRun = null;
    for (const listener of [...listeners]) listener();
  };
  /**
   * Install every chain, held, parked or suspended, changed by `change`. A
   * part none of whose chains changed stays the same value.
   */
  const changeEverywhere = (change: (held: ClaimChain) => ClaimChain): void => {
    const parked = [...parkedChains].map(([key, held]) => [key, change(held)] as const);
    const waiting = suspended.map(change);
    install(
      change(chain),
      parked.every(([key, held]) => parkedChains.get(key) === held)
        ? parkedChains
        : new Map(parked),
      waiting.every((held, index) => suspended[index] === held) ? suspended : waiting,
    );
  };

  const claim = <Own>(
    embedding: Embedding,
    own: (live: () => boolean) => Own,
    sourceEdit?: true,
  ): HostClaim<Own> | undefined => {
    const drawn = embedding.at(-1);
    const drawing = drawn?.key;
    if (drawn === undefined || drawing === undefined) return undefined;
    const granted = claimIn(chain, embedding);
    const selected = selectedIn(chain, editing);
    if (granted !== undefined) {
      // Asked again by the drawing that holds, the chain answers the Claim it
      // holds: the opt-in it was taken with stands.
      if (sourceEdit && !holds(chain, drawing)) editing = new Map([...editing, [drawing, true]]);
      install(granted);
    } else {
      // Beside an open edit, only another edit is granted, which parks it.
      const fresh =
        sourceEdit && selected !== undefined
          ? chainFor(chain, embedding, [...parkedList, ...suspended])
          : undefined;
      if (
        fresh === undefined ||
        selected === undefined ||
        parkedChains.has(drawing) ||
        editOpenOn([chain, ...parkedChains.values()], editing, drawn)
      )
        return undefined;
      editing = new Map([...editing, [drawing, true]]);
      install(fresh, new Map([...parkedChains, [selected, chain]]));
    }
    return {
      release: () => changeEverywhere((held) => releaseIn(held, drawing)),
      exclusively: async <T>(work: (own: Own) => Promise<T>): Promise<T | 'busy'> => {
        const begun = beginExclusive(chain, drawing);
        if (begun === 'busy' || begun === 'not-held') return 'busy';
        const run = {};
        liveRun = run;
        install(begun);
        try {
          return await work(own(() => liveRun === run));
        } finally {
          if (liveRun === run) install(endExclusive(chain, drawing));
        }
      },
    };
  };

  const select = (drawing: DrawingKey): boolean => {
    const chosen = parkedChains.get(drawing);
    if (chosen === undefined) return false;
    const next = replace(chain, chosen);
    const selected = selectedIn(chain, editing);
    if (next === undefined || selected === undefined) return false;
    const parked = new Map([...parkedChains].filter(([key]) => key !== drawing));
    install(next, parked.set(selected, chain));
    return true;
  };

  return {
    protectedBy: (ids, mapId) => {
      if (editing.size === 0) return undefined;
      for (const held of [chain, ...parkedChains.values()]) {
        for (const path of held.holders) {
          const owner = path.at(-1);
          if (!owner || !editing.has(owner.key)) continue;
          for (const drawing of path) {
            if (!ids.includes(drawing.resource)) continue;
            const drawingMap =
              drawing.mapId ??
              held.holders.find((h) => h.at(-1)?.key === drawing.key)?.at(-1)?.mapId;
            if (mapId === undefined || drawingMap === undefined || drawingMap === mapId)
              return owner.title?.() ?? UNTITLED;
          }
        }
      }
      return undefined;
    },
    getState: () => chain,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    exclusiveRunning: () => chain.exclusive !== null,
    withdraws: () => chain.exclusive !== null && admitting === 0,
    admit: (edit) => {
      admitting += 1;
      try {
        return edit();
      } finally {
        admitting -= 1;
      }
    },
    claim,
    select,
    parked: () => parkedList,
    sourceEdits: () => editing,
    editingSource: () => editing.size > 0,
    unmount: (drawing) => changeEverywhere((held) => unmountIn(held, drawing)),
    lent: () => lentDrawings,
    lend: (drawing) => {
      changeLent(drawing, 1);
      let returned = false;
      return () => {
        if (returned) return;
        returned = true;
        changeLent(drawing, -1);
      };
    },
  };
}
