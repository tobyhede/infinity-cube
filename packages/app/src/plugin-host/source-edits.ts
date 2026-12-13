import { deepest, holds, replace, type ClaimChain, type DrawingKey } from './claim-chain';

/** A selected edit that ended, and where it was in the order the edits began. */
export interface EndedEdit {
  readonly key: DrawingKey;
  /** Every edit open when it ended, itself included, in the order they began. */
  readonly order: readonly DrawingKey[];
}

/**
 * The source edits open in the Editor Drawer (ADR 0193), as a pure core over
 * the Claim chain: the selected edit is the deepest one the held chain holds,
 * with any Claim no edit took nested inside it, and each parked edit keeps its
 * own chain, which holds no Claim until it is selected. A Claim no edit took, as an Open Space Resource's own, outlives the edits
 * inside it: where the edit that kept it ends, it is suspended until another
 * edit nests under it or no edit is open. The shell (`plugin-gate.ts`) holds one of these and publishes each next
 * state.
 */
export interface SourceEdits {
  /** The one held chain. */
  readonly chain: ClaimChain;
  /** Each parked source edit's chain, by its drawing. */
  readonly parked: ReadonlyMap<DrawingKey, ClaimChain>;
  /** Every drawing that took its Claim to edit, selected or parked, in the order they began. */
  readonly edits: ReadonlyMap<DrawingKey, true>;
  /**
   * The chains of Claims no edit took, whose drawings have not released them
   * and which neither `chain` nor a parked chain holds. Like a parked chain,
   * each holds no Claim until it returns.
   */
  readonly suspended: readonly ClaimChain[];
  /**
   * The selected edit that ended while exclusive work ran. That work refuses
   * to select another, so the edit beside this one is selected once it ends.
   */
  readonly ended: EndedEdit | null;
}

/** The chains that hold a Claim none of `kept`, nor a chain before them, holds. */
function notHeldIn(
  kept: readonly ClaimChain[],
  chains: readonly ClaimChain[],
): readonly ClaimChain[] {
  const left: ClaimChain[] = [];
  for (const each of chains) {
    const key = deepest(each);
    if (key !== undefined && ![...kept, ...left].some((held) => holds(held, key))) left.push(each);
  }
  return left;
}

/** The selected source edit: the deepest holder that took its Claim to edit. */
export function selectedIn(
  chain: ClaimChain,
  edits: ReadonlyMap<DrawingKey, true>,
): DrawingKey | undefined {
  return chain.holders
    .map((embedding) => embedding.at(-1)?.key)
    .findLast((key) => key !== undefined && edits.has(key));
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
 * `nextParked`. A parked chain that no longer holds its edit is parked no
 * more, and an edit held nowhere has ended. Where the selected edit ended, the
 * edit beside it in the order they began is selected and takes the Claim, so
 * the Claim stays held while an edit is open. While exclusive work runs that
 * choice waits in `ended`, and is made from the edits still open once the work
 * ends. What an ended edit's chain still holds is suspended unless another
 * chain holds it, and returns once the chain is empty
 * (`packages/app/test/plugin-host.test.ts`, `returns an Open Space Resource’s
 * own Claim once the containing edit ends, where $how`). Unchanged
 * parked chains and edits keep their identity.
 */
export function settleEdits(
  prior: SourceEdits,
  next: ClaimChain,
  nextParked: ReadonlyMap<DrawingKey, ClaimChain> = prior.parked,
  nextSuspended: readonly ClaimChain[] = prior.suspended,
): SourceEdits {
  let chain = next;
  let parked = new Map([...nextParked].filter(([key, held]) => holds(held, key)));
  const outliving = [...nextSuspended];
  for (const [key, held] of nextParked) if (!parked.has(key)) outliving.push(held);
  const open = (key: DrawingKey): boolean => holds(chain, key) || parked.has(key);
  const wasSelected = selectedIn(prior.chain, prior.edits);
  let ended =
    wasSelected !== undefined && !open(wasSelected)
      ? { key: wasSelected, order: [...prior.edits.keys()] }
      : prior.ended;
  if (selectedIn(chain, prior.edits) !== undefined) ended = null;
  if (ended !== null && chain.exclusive === null) {
    const beside = besideIn(ended.order, ended.key, (key) => parked.has(key));
    ended = null;
    const chosen = beside === undefined ? undefined : parked.get(beside);
    if (chosen !== undefined) {
      outliving.push(chain);
      chain = replace(chain, chosen) ?? chain;
      parked = new Map([...parked].filter(([key]) => key !== beside));
    }
  }
  let suspended = notHeldIn([chain, ...parked.values()], outliving);
  const [returning, ...rest] = suspended;
  if (returning !== undefined && chain.holders.length === 0) {
    chain = returning;
    suspended = rest;
  }
  const sameParked =
    parked.size === prior.parked.size &&
    [...parked].every(([key, held]) => prior.parked.get(key) === held);
  const edits = [...prior.edits.keys()].every(open)
    ? prior.edits
    : new Map([...prior.edits].filter(([key]) => open(key)));
  return { chain, parked: sameParked ? prior.parked : parked, edits, suspended, ended };
}
