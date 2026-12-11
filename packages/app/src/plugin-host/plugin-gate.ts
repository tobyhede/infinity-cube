import {
  beginExclusive,
  chainFor,
  claim as claimIn,
  deepest,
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
   * chain refuses. A Claim taken to edit while a source edit holds the deepest
   * Claim parks that edit and takes the Claim in its place (ADR 0193), unless
   * another drawing of the Resource has an edit open. `own` builds the
   * commits exclusive work may use, live while `live()` is.
   */
  readonly claim: <Own>(
    embedding: Embedding,
    own: (live: () => boolean) => Own,
    editor?: true,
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
 * The Resources a canvas drawn inside `embeddedIn` draws as editors: those
 * whose editing drawing is one of that canvas's own, embedded in exactly
 * `embeddedIn`, and not a drawing inside another Resource's rect.
 */
export function editorsOn(
  chain: ClaimChain,
  sourceEdits: ReadonlyMap<DrawingKey, true>,
  embeddedIn: Embedding,
): ReadonlyMap<string, true> {
  const drawn = new Map<string, true>();
  for (const embedding of chain.holders) {
    const drawing = embedding.at(-1);
    if (drawing === undefined || !sourceEdits.has(drawing.key)) continue;
    if (embedding.length !== embeddedIn.length + 1) continue;
    if (embeddedIn.every((outer, index) => embedding[index]?.key === outer.key))
      drawn.set(drawing.resource, true);
  }
  return drawn;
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

export function createPluginGate(): PluginGate {
  let chain: ClaimChain = NO_CLAIMS;
  /** Each parked source edit's chain, by its drawing, which holds no Claim (ADR 0193). */
  let parkedChains: ReadonlyMap<DrawingKey, ClaimChain> = new Map();
  let parkedList: readonly ClaimChain[] = [];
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
  /** The source edit that holds the Claim: the deepest holder, where it took its Claim to edit. */
  const selectedIn = (held: ClaimChain): DrawingKey | undefined => {
    const key = deepest(held);
    return key !== undefined && editing.has(key) ? key : undefined;
  };
  /**
   * Install the next chain and parked chains. A parked chain that no longer
   * holds its edit is dropped, and an edit held nowhere has ended. Where the
   * selected edit ended, the edit beside it in the order they began is
   * selected and takes the Claim, so the Claim stays held while an edit is
   * open (ADR 0193).
   */
  const install = (
    next: ClaimChain,
    nextParked: ReadonlyMap<DrawingKey, ClaimChain> = parkedChains,
  ): void => {
    if (next === chain && nextParked === parkedChains) return;
    const order = [...editing.keys()];
    const wasSelected = selectedIn(chain);
    let installed = next;
    let parked = new Map([...nextParked].filter(([key, held]) => holds(held, key)));
    const open = (key: DrawingKey): boolean => holds(installed, key) || parked.has(key);
    if (wasSelected !== undefined && !open(wasSelected) && installed.exclusive === null) {
      const deepestNow = deepest(installed);
      if (deepestNow === undefined || !editing.has(deepestNow) || !holds(installed, deepestNow)) {
        const beside = besideIn(order, wasSelected, (key) => parked.has(key));
        const chosen = beside === undefined ? undefined : parked.get(beside);
        if (beside !== undefined && chosen !== undefined && keepsOuter(installed, chosen)) {
          installed = replace(installed, chosen) ?? installed;
          parked = new Map([...parked].filter(([key]) => key !== beside));
        }
      }
    }
    chain = installed;
    if (
      parked.size !== parkedChains.size ||
      [...parked].some(([key, held]) => parkedChains.get(key) !== held)
    ) {
      parkedChains = parked;
      parkedList = [...parked.values()];
    }
    if (chain.exclusive === null) liveRun = null;
    if ([...editing.keys()].some((drawing) => !open(drawing)))
      editing = new Map([...editing].filter(([drawing]) => open(drawing)));
    for (const listener of [...listeners]) listener();
  };
  /** Every parked chain changed by `change`: the same map where none changed. */
  const everywhere = (
    change: (held: ClaimChain) => ClaimChain,
  ): ReadonlyMap<DrawingKey, ClaimChain> => {
    const changed = [...parkedChains].map(([key, held]) => [key, change(held)] as const);
    return changed.every(([key, held]) => parkedChains.get(key) === held)
      ? parkedChains
      : new Map(changed);
  };
  const releaseEverywhere = (drawing: DrawingKey): void =>
    install(
      releaseIn(chain, drawing),
      everywhere((held) => releaseIn(held, drawing)),
    );
  /**
   * Whether `next` holds every Claim of `held` that no source edit took, as
   * an Open Space Resource's Edit around an edit: replacing `held` with it
   * then drops no such Claim, which nothing would park or release (ADR 0193).
   */
  const keepsOuter = (held: ClaimChain, next: ClaimChain): boolean =>
    held.holders.every((embedding) => {
      const key = embedding.at(-1)?.key;
      return key === undefined || editing.has(key) || holds(next, key);
    });
  /** Whether a drawing of `resource` other than `key` has a source edit open. */
  const editOpenOn = (resource: string, key: DrawingKey): boolean =>
    [chain, ...parkedChains.values()].some((held) =>
      held.holders.some((embedding) => {
        const drawing = embedding.at(-1);
        return drawing?.resource === resource && drawing.key !== key && editing.has(drawing.key);
      }),
    );

  const claim = <Own>(
    embedding: Embedding,
    own: (live: () => boolean) => Own,
    editor?: true,
  ): HostClaim<Own> | undefined => {
    const drawn = embedding.at(-1);
    const drawing = drawn?.key;
    if (drawn === undefined || drawing === undefined) return undefined;
    const granted = claimIn(chain, embedding);
    const selected = selectedIn(chain);
    if (granted !== undefined) {
      // Asked again by the drawing that holds, the chain answers the Claim it
      // holds: the opt-in it was taken with stands.
      if (editor && !holds(chain, drawing)) editing = new Map([...editing, [drawing, true]]);
      install(granted);
    } else {
      // Beside an open edit, only another edit is granted, which parks it.
      const fresh = editor && selected !== undefined ? chainFor(chain, embedding) : undefined;
      if (
        fresh === undefined ||
        selected === undefined ||
        !keepsOuter(chain, fresh) ||
        parkedChains.has(drawing) ||
        editOpenOn(drawn.resource, drawing)
      )
        return undefined;
      editing = new Map([...editing, [drawing, true]]);
      install(fresh, new Map([...parkedChains, [selected, chain]]));
    }
    return {
      release: () => releaseEverywhere(drawing),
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
    if (next === undefined) return false;
    const selected = selectedIn(chain);
    if (!keepsOuter(chain, chosen)) return false;
    const parked = new Map([...parkedChains].filter(([key]) => key !== drawing));
    if (selected !== undefined) parked.set(selected, chain);
    install(next, parked);
    return true;
  };

  return {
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
    unmount: (drawing) =>
      install(
        unmountIn(chain, drawing),
        everywhere((held) => unmountIn(held, drawing)),
      ),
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

/**
 * The key beside `ended` in `order` that `open` answers for: the next one
 * after it, or else the nearest before it (ADR 0193).
 */
function besideIn(
  order: readonly DrawingKey[],
  ended: DrawingKey,
  open: (key: DrawingKey) => boolean,
): DrawingKey | undefined {
  const at = order.indexOf(ended);
  return order.slice(at + 1).find(open) ?? order.slice(0, Math.max(at, 0)).reverse().find(open);
}
