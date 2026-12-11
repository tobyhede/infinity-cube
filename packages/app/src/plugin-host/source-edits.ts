import { deepest, holds, replace, type ClaimChain, type DrawingKey } from './claim-chain';

/**
 * The source edits open in the Editor Drawer (ADR 0193), as a pure core over
 * the Claim chain: the selected edit holds the chain's deepest Claim, and each
 * parked edit keeps its own chain, which holds no Claim until it is selected.
 * The shell (`plugin-gate.ts`) holds one of these and publishes each next
 * state.
 */
export interface SourceEdits {
  /** The one held chain. */
  readonly chain: ClaimChain;
  /** Each parked source edit's chain, by its drawing. */
  readonly parked: ReadonlyMap<DrawingKey, ClaimChain>;
  /** Every drawing that took its Claim to edit, selected or parked, in the order they began. */
  readonly edits: ReadonlyMap<DrawingKey, true>;
}

/** The source edit that holds the Claim: the deepest holder, where it took its Claim to edit. */
export function selectedIn(
  chain: ClaimChain,
  edits: ReadonlyMap<DrawingKey, true>,
): DrawingKey | undefined {
  const key = deepest(chain);
  return key !== undefined && edits.has(key) ? key : undefined;
}

/**
 * Whether `next` holds every Claim of `held` that no source edit took, as an
 * Open Space Resource's Edit around an edit: replacing `held` with it then
 * drops no such Claim, which nothing would park or release (ADR 0193).
 */
export function keepsOuter(
  held: ClaimChain,
  next: ClaimChain,
  edits: ReadonlyMap<DrawingKey, true>,
): boolean {
  return held.holders.every((embedding) => {
    const key = embedding.at(-1)?.key;
    return key === undefined || edits.has(key) || holds(next, key);
  });
}

/**
 * The key beside `ended` in `order` that `open` answers for: the next one
 * after it, or else the nearest before it (ADR 0193).
 */
export function besideIn(
  order: readonly DrawingKey[],
  ended: DrawingKey,
  open: (key: DrawingKey) => boolean,
): DrawingKey | undefined {
  const at = order.indexOf(ended);
  return order.slice(at + 1).find(open) ?? order.slice(0, Math.max(at, 0)).reverse().find(open);
}

/**
 * The state after `prior` once the chain becomes `next` and the parked chains
 * `nextParked`. A parked chain that no longer holds its edit is dropped, and
 * an edit held nowhere has ended. Where the selected edit ended, the edit
 * beside it in the order they began is selected and takes the Claim, so the
 * Claim stays held while an edit is open. Unchanged parts keep their identity.
 */
export function settleEdits(
  prior: SourceEdits,
  next: ClaimChain,
  nextParked: ReadonlyMap<DrawingKey, ClaimChain> = prior.parked,
): SourceEdits {
  let chain = next;
  let parked = new Map([...nextParked].filter(([key, held]) => holds(held, key)));
  const open = (key: DrawingKey): boolean => holds(chain, key) || parked.has(key);
  const wasSelected = selectedIn(prior.chain, prior.edits);
  if (
    wasSelected !== undefined &&
    !open(wasSelected) &&
    chain.exclusive === null &&
    selectedIn(chain, prior.edits) === undefined
  ) {
    const beside = besideIn([...prior.edits.keys()], wasSelected, (key) => parked.has(key));
    const chosen = beside === undefined ? undefined : parked.get(beside);
    if (chosen !== undefined && keepsOuter(chain, chosen, prior.edits)) {
      chain = replace(chain, chosen) ?? chain;
      parked = new Map([...parked].filter(([key]) => key !== beside));
    }
  }
  const sameParked =
    parked.size === prior.parked.size &&
    [...parked].every(([key, held]) => prior.parked.get(key) === held);
  const edits = [...prior.edits.keys()].every(open)
    ? prior.edits
    : new Map([...prior.edits].filter(([key]) => open(key)));
  return { chain, parked: sameParked ? prior.parked : parked, edits };
}
