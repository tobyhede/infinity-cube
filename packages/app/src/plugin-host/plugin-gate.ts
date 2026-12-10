import type { Size } from '@project/resource-api/domain';
import type { EditorSizing } from '@project/resource-api/view';
import {
  beginExclusive,
  claim as claimIn,
  endExclusive,
  holds,
  NO_CLAIMS,
  release as releaseIn,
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
  /**
   * The size its editor suggests, drawn from here while the Claim is held. A
   * Claim taken without `editor`, or released, is no editor and ignores it.
   */
  suggestEditorSize(size: Size): void;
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
   * chain refuses. `own` builds the commits exclusive work may use, live while
   * `live()` is.
   */
  readonly claim: <Own>(
    embedding: Embedding,
    own: (live: () => boolean) => Own,
    editor?: EditorSizing,
  ) => HostClaim<Own> | undefined;
  /**
   * The source edits running: each drawing whose Claim was taken to edit,
   * with the sizing its editor asks for, until its Claim is released or
   * unmounted, however long that release waits. The same value while they
   * are unchanged.
   */
  readonly sourceEdits: () => ReadonlyMap<DrawingKey, EditorSizing>;
  /**
   * Whether a source edit's Claim is held anywhere: some drawing took its
   * Claim to edit (ADR 0192). The open set and the browser location hold
   * leaving the Map on it (`packages/app/test/open-spaces.test.tsx`, `holds
   * Entering, switching and Exit during a source edit`;
   * `packages/app/test/browser-location.test.ts`, `holds leaving the Map
   * during a source edit and keeps Graphs live`), and Availability withdraws
   * Full View (`packages/app/test/authoring-availability.test.ts`, `withdraws
   * what a source edit whose Claim is held takes away`).
   */
  readonly editingSource: () => boolean;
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
  sourceEdits: ReadonlyMap<DrawingKey, EditorSizing>,
  embeddedIn: Embedding,
): ReadonlyMap<string, EditorSizing> {
  const drawn = new Map<string, EditorSizing>();
  for (const embedding of chain.holders) {
    const drawing = embedding.at(-1);
    const edit = drawing === undefined ? undefined : sourceEdits.get(drawing.key);
    if (drawing === undefined || edit === undefined) continue;
    if (embedding.length !== embeddedIn.length + 1) continue;
    if (embeddedIn.every((outer, index) => embedding[index]?.key === outer.key))
      drawn.set(drawing.resource, edit);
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
  sourceEdits: ReadonlyMap<DrawingKey, EditorSizing>,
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
  let editing: ReadonlyMap<DrawingKey, EditorSizing> = new Map();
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
  const install = (next: ClaimChain): void => {
    if (next === chain) return;
    chain = next;
    if (chain.exclusive === null) liveRun = null;
    if ([...editing.keys()].some((drawing) => !holds(chain, drawing)))
      editing = new Map([...editing].filter(([drawing]) => holds(chain, drawing)));
    for (const listener of [...listeners]) listener();
  };

  const claim = <Own>(
    embedding: Embedding,
    own: (live: () => boolean) => Own,
    editor?: EditorSizing,
  ): HostClaim<Own> | undefined => {
    const drawing = embedding.at(-1)?.key;
    const next = claimIn(chain, embedding);
    if (drawing === undefined || next === undefined) return undefined;
    // Asked again by the drawing that holds, the chain answers the Claim it
    // holds: the opt-in it was taken with stands.
    if (editor !== undefined && !holds(chain, drawing))
      editing = new Map([...editing, [drawing, editor]]);
    install(next);
    return {
      release: () => install(releaseIn(chain, drawing)),
      suggestEditorSize: (size) => {
        const sizing = editing.get(drawing);
        if (sizing === undefined) return;
        const was = sizing.suggestedSize;
        if (was?.width === size.width && was.height === size.height) return;
        editing = new Map([...editing, [drawing, { ...sizing, suggestedSize: size }]]);
        for (const listener of [...listeners]) listener();
      },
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
    sourceEdits: () => editing,
    editingSource: () => editing.size > 0,
    unmount: (drawing) => install(unmountIn(chain, drawing)),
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
