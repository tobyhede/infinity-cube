import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { uuidSchema, type ResourceDocument } from '@project/core';
import type { ObserverErrorReporter } from '@project/persistence';
import { isStoredAsset, type Answer, type StoreAnswer } from '@project/resource-api/domain';
import type { PluginOperations } from '@project/ui';
import {
  beginExclusive,
  claim,
  deepest,
  endExclusive,
  heldByAnotherDrawing,
  holds,
  NO_CLAIMS,
  release,
  unmount,
  type ClaimChain,
  type Drawing,
} from '../src/plugin-host/claim-chain';
import {
  answerOf,
  completeAsAnswer,
  pluginSurfaceOperations,
  type PluginHost,
} from '../src/plugin-host/plugin-commits';
import {
  createPluginGate,
  embedsEditor,
  type HostClaim,
  type PluginGate,
} from '../src/plugin-host/plugin-gate';
import type { AuthoringResult, Settle } from '../src/space-authoring';

const RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-0000000000a1');
const FACTS = { authorOnCanvas: true, editable: true, besideNestedEdit: false };
const ROOT_MAP = uuidSchema.parse('00000000-0000-4000-8000-0000000000c1');
const INNER_MAP = uuidSchema.parse('00000000-0000-4000-8000-0000000000c2');
const OTHER_MAP = uuidSchema.parse('00000000-0000-4000-8000-0000000000c3');

/** Why storing refused, or undefined for a store that answered a reference. */
const refusalOf = (stored: StoreAnswer | undefined): string | undefined =>
  stored === undefined || isStoredAsset(stored) ? undefined : stored.refused;

/** Why an answer refused, or undefined for one that did not. */
const reasonOf = (answer: Answer | undefined): string | undefined =>
  answer === undefined || answer === 'completed' || answer === 'unchanged'
    ? undefined
    : answer.refused;

/** Drawings of Resources `a`, `b` and `c`, each keyed for its own surface. */
const drawingOf = (resource: string): Drawing => ({ resource, key: Symbol(resource) });
const A = drawingOf('a');
const B = drawingOf('b');
const C = drawingOf('c');

/** A Claim the gate answered, or its refusal. */
type Held = HostClaim<null> | undefined;

describe('the Claim chain (ADR 0142)', () => {
  it('grants a first Claim to any drawing, and a later one only inside the deepest', () => {
    const outer = claim(NO_CLAIMS, [A]);
    expect(outer).toEqual({ holders: [[A]], exclusive: null, releasing: [] });
    if (outer === undefined) return;
    expect(claim(outer, [B])).toBeUndefined();
    expect(claim(outer, [A])).toBe(outer);
    const inner = claim(outer, [A, B]);
    expect(inner?.holders).toEqual([[A], [A, B]]);
    if (inner === undefined) return;
    expect(deepest(inner)).toBe(B.key);
    expect(claim(inner, [A, C])).toBeUndefined();
  });

  it('releases the deepest Claim at once, returning to the one outside it', () => {
    const chain: ClaimChain = { holders: [[A], [A, B]], exclusive: null, releasing: [] };
    expect(release(chain, B.key)).toEqual({ holders: [[A]], exclusive: null, releasing: [] });
    expect(release(NO_CLAIMS, A.key)).toBe(NO_CLAIMS);
  });

  it('keeps an outer Claim released while an inner one runs, and completes it when that one is released', () => {
    const chain: ClaimChain = { holders: [[A], [A, B]], exclusive: null, releasing: [] };
    const pending = release(chain, A.key);
    expect(pending).toEqual({ ...chain, releasing: [A.key] });
    expect(holds(pending, A.key)).toBe(true);
    expect(release(pending, A.key)).toBe(pending);
    expect(beginExclusive(pending, A.key)).toBe('not-held');
    expect(release(pending, B.key)).toEqual(NO_CLAIMS);
  });

  it('completes an outer release when the Claim inside it unmounts', () => {
    const chain: ClaimChain = { holders: [[A], [A, B]], exclusive: null, releasing: [A.key] };
    expect(unmount(chain, B.key)).toEqual(NO_CLAIMS);
  });

  it('keeps a Claim released during its exclusive work until that work ends', () => {
    const held: ClaimChain = { holders: [[A], [A, B]], exclusive: B.key, releasing: [] };
    const pending = release(held, B.key);
    expect(pending).toEqual({ ...held, releasing: [B.key] });
    expect(deepest(pending)).toBe(B.key);
    expect(endExclusive(pending, B.key)).toEqual({
      holders: [[A]],
      exclusive: null,
      releasing: [],
    });
    // An outer release pending behind it completes with it.
    expect(endExclusive(release(pending, A.key), B.key)).toEqual(NO_CLAIMS);
  });

  it('releases a drawing and every Claim inside it when it unmounts, ending their work', () => {
    const chain: ClaimChain = {
      holders: [[A], [A, B], [A, B, C]],
      exclusive: C.key,
      releasing: [C.key],
    };
    expect(unmount(chain, B.key)).toEqual({ holders: [[A]], exclusive: null, releasing: [] });
    expect(unmount(chain, Symbol('z'))).toBe(chain);
  });

  it('runs exclusive work one at a time, for a holder, and grants nothing while it runs', () => {
    const held: ClaimChain = { holders: [[A], [A, B]], exclusive: null, releasing: [] };
    expect(beginExclusive(NO_CLAIMS, A.key)).toBe('not-held');
    const running = beginExclusive(held, B.key);
    expect(running).toEqual({ ...held, exclusive: B.key });
    if (running === 'busy' || running === 'not-held') return;
    expect(beginExclusive(running, A.key)).toBe('busy');
    expect(claim(running, [A, B, C])).toBeUndefined();
    expect(endExclusive(running, B.key)).toEqual(held);
  });

  it('keeps two drawings of one Resource apart: one Claim, and unmounting the other keeps it', () => {
    const first = drawingOf('a');
    const second = drawingOf('a');
    const held = claim(NO_CLAIMS, [first]);
    expect(held).toBeDefined();
    if (held === undefined) return;
    expect(claim(held, [second])).toBeUndefined();
    expect(holds(held, first.key)).toBe(true);
    expect(holds(held, second.key)).toBe(false);
    expect(unmount(held, second.key)).toBe(held);
    expect(release(held, second.key)).toBe(held);
  });

  it('says another drawing holds the Resource only to a drawing of it that does not hold', () => {
    const first = drawingOf('a');
    const second = drawingOf('a');
    const held = claim(NO_CLAIMS, [first]);
    if (held === undefined) throw new Error('A first Claim is granted.');
    expect(heldByAnotherDrawing(held, second)).toBe(true);
    expect(heldByAnotherDrawing(held, first)).toBe(false);
    expect(heldByAnotherDrawing(held, B)).toBe(false);
    expect(heldByAnotherDrawing(NO_CLAIMS, second)).toBe(false);
    // Nor to a drawing embedded in the holder, which is not the same Resource.
    const inner = claim(held, [first, B]);
    if (inner === undefined) throw new Error('An embedded drawing may claim.');
    expect(heldByAnotherDrawing(inner, second)).toBe(true);
    expect(heldByAnotherDrawing(inner, drawingOf('b'))).toBe(true);
  });

  it('keeps every chain a run of drawings each embedded in the one before', () => {
    const drawings = [A, B, C, drawingOf('a')];
    const step = fc.oneof(
      fc.record({
        kind: fc.constant('claim' as const),
        embedding: fc.array(fc.constantFrom(...drawings), { minLength: 1, maxLength: 3 }),
      }),
      fc.record({ kind: fc.constant('release' as const), drawing: fc.constantFrom(...drawings) }),
      fc.record({ kind: fc.constant('unmount' as const), drawing: fc.constantFrom(...drawings) }),
      fc.record({ kind: fc.constant('begin' as const), drawing: fc.constantFrom(...drawings) }),
      fc.record({ kind: fc.constant('end' as const), drawing: fc.constantFrom(...drawings) }),
    );
    fc.assert(
      fc.property(fc.array(step, { maxLength: 20 }), (steps) => {
        let chain = NO_CLAIMS;
        for (const next of steps) {
          if (next.kind === 'claim') chain = claim(chain, next.embedding) ?? chain;
          else if (next.kind === 'release') chain = release(chain, next.drawing.key);
          else if (next.kind === 'unmount') chain = unmount(chain, next.drawing.key);
          else if (next.kind === 'end') chain = endExclusive(chain, next.drawing.key);
          else {
            const begun = beginExclusive(chain, next.drawing.key);
            if (begun !== 'busy' && begun !== 'not-held') chain = begun;
          }
          chain.holders.forEach((embedding, index) => {
            const outer = chain.holders[index - 1];
            if (outer === undefined) return;
            expect(embedding.slice(0, outer.length)).toEqual(outer);
            expect(embedding.length).toBeGreaterThan(outer.length);
          });
          if (chain.exclusive !== null) expect(holds(chain, chain.exclusive)).toBe(true);
          // A release is pending only for a holder, and only while something
          // runs inside it: a Claim inside it, or its own exclusive work.
          const top = deepest(chain);
          for (const pending of chain.releasing) expect(holds(chain, pending)).toBe(true);
          if (top !== undefined && chain.releasing.includes(top)) {
            expect(chain.exclusive).toBe(top);
          }
          // At most one drawing of a Resource holds a Claim.
          const held = chain.holders.map((embedding) => embedding.at(-1));
          for (const drawing of held) {
            if (drawing === undefined) continue;
            const others = held.filter(
              (other) => other?.resource === drawing.resource && other.key !== drawing.key,
            );
            expect(others).toEqual([]);
          }
        }
      }),
    );
  });
});

describe('the plugin gate', () => {
  it('answers busy to exclusive work while other work runs, and withdraws the gate after', async () => {
    const gate = createPluginGate();
    const held = gate.claim([A], (live) => ({ live }));
    expect(held).toBeDefined();
    let liveInside: () => boolean = () => false;
    let finish: () => void = () => undefined;
    const running = held?.exclusively(
      (own) =>
        new Promise<string>((resolve) => {
          liveInside = own.live;
          finish = () => resolve('done');
        }),
    );
    expect(gate.exclusiveRunning()).toBe(true);
    expect(liveInside()).toBe(true);
    await expect(held?.exclusively(() => Promise.resolve('again'))).resolves.toBe('busy');
    finish();
    await expect(running).resolves.toBe('done');
    expect(liveInside()).toBe(false);
    expect(gate.exclusiveRunning()).toBe(false);
  });

  it('completes a release asked for during exclusive work once that work settles', async () => {
    const gate = createPluginGate();
    const held = gate.claim([A], () => null);
    let finish: () => void = () => undefined;
    const running = held?.exclusively(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    held?.release();
    expect(holds(gate.getState(), A.key)).toBe(true);
    await expect(held?.exclusively(() => Promise.resolve('again'))).resolves.toBe('busy');
    finish();
    await running;
    expect(gate.getState()).toEqual(NO_CLAIMS);
    expect(gate.claim([B], () => null)).toBeDefined();
  });

  it('ends exclusive work that rejects, handing back its rejection, so a Claim may run again', async () => {
    const gate = createPluginGate();
    const held = gate.claim([A], (live) => ({ live }));
    let liveInside: () => boolean = () => false;
    const failure = new Error('Unable to store an asset: HTTP 500');
    const running = held?.exclusively((own) => {
      liveInside = own.live;
      return Promise.reject(failure);
    });
    expect(gate.exclusiveRunning()).toBe(true);
    await expect(running).rejects.toBe(failure);
    expect(liveInside()).toBe(false);
    expect(gate.exclusiveRunning()).toBe(false);
    expect(gate.withdraws()).toBe(false);
    held?.release();
    expect(gate.getState()).toEqual(NO_CLAIMS);
    expect(gate.claim([B], () => null)).toBeDefined();
  });

  it('refuses a second chain, and releases on unmount', () => {
    const gate = createPluginGate();
    const listener = vi.fn();
    gate.subscribe(listener);
    expect(gate.claim([A], () => null)).toBeDefined();
    expect(gate.claim([B], () => null)).toBeUndefined();
    gate.unmount(A.key);
    expect(gate.getState()).toEqual(NO_CLAIMS);
    expect(gate.claim([B], () => null)).toBeDefined();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('ends exclusive work’s commits when its surface unmounts, so only one run is ever live', async () => {
    const gate = createPluginGate();
    let firstLive: () => boolean = () => true;
    let finishFirst: () => void = () => undefined;
    const first = gate
      .claim([A], (live) => ({ live }))
      ?.exclusively(
        (own) =>
          new Promise<void>((resolve) => {
            firstLive = own.live;
            finishFirst = resolve;
          }),
      );
    expect(firstLive()).toBe(true);

    gate.unmount(A.key);
    expect(firstLive()).toBe(false);
    expect(gate.exclusiveRunning()).toBe(false);

    // A second surface may now run, and the first run's commits stay ended.
    let secondLive: () => boolean = () => false;
    let finishSecond: () => void = () => undefined;
    const second = gate
      .claim([B], (live) => ({ live }))
      ?.exclusively(
        (own) =>
          new Promise<void>((resolve) => {
            secondLive = own.live;
            finishSecond = resolve;
          }),
      );
    expect(secondLive()).toBe(true);
    expect(firstLive()).toBe(false);

    // The first run settling late does not end the second.
    finishFirst();
    await first;
    expect(gate.exclusiveRunning()).toBe(true);
    expect(secondLive()).toBe(true);
    finishSecond();
    await second;
    expect(gate.exclusiveRunning()).toBe(false);
  });

  it('keeps an unmounted surface’s run ended when the same surface claims and runs again', async () => {
    const gate = createPluginGate();
    let firstLive: () => boolean = () => true;
    let finishFirst: () => void = () => undefined;
    const first = gate
      .claim([A], (live) => ({ live }))
      ?.exclusively(
        (own) =>
          new Promise<void>((resolve) => {
            firstLive = own.live;
            finishFirst = resolve;
          }),
      );
    gate.unmount(A.key);
    let againLive: () => boolean = () => false;
    let finishAgain: () => void = () => undefined;
    const again = gate
      .claim([A], (live) => ({ live }))
      ?.exclusively(
        (own) =>
          new Promise<void>((resolve) => {
            againLive = own.live;
            finishAgain = resolve;
          }),
      );
    expect(againLive()).toBe(true);
    expect(firstLive()).toBe(false);
    finishFirst();
    await first;
    expect(againLive()).toBe(true);
    expect(gate.exclusiveRunning()).toBe(true);
    finishAgain();
    await again;
  });
});

describe('a Claim taken for a source edit (ADR 0193)', () => {
  it('lists the Resource’s source edit while its Claim is held, and drops it however the Claim ends', () => {
    const gate = createPluginGate();
    const held = gate.claim([A], () => null, true);
    expect(gate.sourceEdits()).toEqual(new Map([[A.key, true]]));
    held?.release();
    expect(gate.sourceEdits().size).toBe(0);
    gate.claim([A], () => null, true);
    expect(gate.sourceEdits()).toEqual(new Map([[A.key, true]]));
    gate.unmount(A.key);
    expect(gate.sourceEdits().size).toBe(0);
  });

  it('lists no source edit for a Claim that does not opt in, nor for one the chain refuses', () => {
    const gate = createPluginGate();
    gate.claim([A], () => null);
    expect(gate.sourceEdits().size).toBe(0);
    expect(gate.claim([B], () => null, true)).toBeUndefined();
    expect(gate.sourceEdits().size).toBe(0);
  });

  it('keeps a source edit whose release waits on a Claim inside it, until that one ends', () => {
    const gate = createPluginGate();
    const outer = gate.claim([A], () => null, true);
    const inner = gate.claim([A, B], () => null);
    outer?.release();
    expect([...gate.sourceEdits().keys()]).toEqual([A.key]);
    inner?.release();
    expect(gate.sourceEdits().size).toBe(0);
  });

  it('keeps its answer while the source edits are unchanged, so a reader re-renders only on a change', () => {
    const gate = createPluginGate();
    const listener = vi.fn();
    gate.subscribe(listener);
    const before = gate.sourceEdits();
    gate.claim([A], () => null);
    expect(gate.sourceEdits()).toBe(before);
    gate.getState();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('says a source edit runs while any Claim taken to edit is held, and at no other Claim', () => {
    const gate = createPluginGate();
    expect(gate.editingSource()).toBe(false);
    const outer = gate.claim([A], () => null);
    expect(gate.editingSource()).toBe(false);
    const inner = gate.claim([A, B], () => null, true);
    expect(gate.editingSource()).toBe(true);
    inner?.release();
    expect(gate.editingSource()).toBe(false);
    outer?.release();
  });

  it('names the Resources whose drawing embeds an editor, and not the editor itself', () => {
    const gate = createPluginGate();
    gate.claim([A], () => null);
    expect(embedsEditor(gate.getState(), gate.sourceEdits(), 'a')).toBe(false);
    gate.claim([A, B], () => null, true);
    expect(embedsEditor(gate.getState(), gate.sourceEdits(), 'a')).toBe(true);
    expect(embedsEditor(gate.getState(), gate.sourceEdits(), 'b')).toBe(false);
    expect(embedsEditor(gate.getState(), gate.sourceEdits(), 'c')).toBe(false);
  });
});

describe('several source edits, one holding the Claim (ADR 0193)', () => {
  it('parks the selected edit when another drawing takes a Claim to edit, keeping both edits open', () => {
    const gate = createPluginGate();
    gate.claim([A], () => null, true);
    const second = gate.claim([B], () => null, true);
    expect(second).toBeDefined();
    expect(gate.getState().holders).toEqual([[B]]);
    expect([...gate.sourceEdits().keys()]).toEqual([A.key, B.key]);
    expect(gate.editingSource()).toBe(true);
  });

  it('selects a parked edit in one step, parking the selected one, with a Claim held throughout', () => {
    const gate = createPluginGate();
    gate.claim([A], () => null, true);
    gate.claim([B], () => null, true);
    const seen: (readonly unknown[])[] = [];
    gate.subscribe(() => seen.push(gate.getState().holders));
    expect(gate.select(A.key)).toBe(true);
    expect(gate.getState().holders).toEqual([[A]]);
    expect(seen).toEqual([[[A]]]);
    expect(gate.parked()).toEqual([{ holders: [[B]], exclusive: null, releasing: [] }]);
    expect(gate.select(A.key)).toBe(false);
    expect(gate.select(C.key)).toBe(false);
  });

  it('ends a parked edit on its release, leaving the selected edit and its Claim', () => {
    const gate = createPluginGate();
    const first = gate.claim([A], () => null, true);
    gate.claim([B], () => null, true);
    first?.release();
    expect(gate.getState().holders).toEqual([[B]]);
    expect([...gate.sourceEdits().keys()]).toEqual([B.key]);
    expect(gate.parked()).toEqual([]);
  });

  it('selects the edit beside the selected one when it ends, and holds nothing once the last ends', () => {
    const gate = createPluginGate();
    const first = gate.claim([A], () => null, true);
    const second = gate.claim([B], () => null, true);
    const third = gate.claim([C], () => null, true);
    gate.select(B.key);
    second?.release();
    // The next one after it, where there is one.
    expect(gate.getState().holders).toEqual([[C]]);
    third?.release();
    // Otherwise the one before it.
    expect(gate.getState().holders).toEqual([[A]]);
    first?.release();
    expect(gate.getState()).toEqual(NO_CLAIMS);
    expect(gate.editingSource()).toBe(false);
  });

  it('selects the edit beside one whose drawing unmounts, and ends a parked one that unmounts', () => {
    const gate = createPluginGate();
    gate.claim([A], () => null, true);
    gate.claim([B], () => null, true);
    gate.claim([C], () => null, true);
    gate.unmount(A.key);
    expect([...gate.sourceEdits().keys()]).toEqual([B.key, C.key]);
    gate.unmount(C.key);
    expect(gate.getState().holders).toEqual([[B]]);
  });

  it('parks and selects an edit inside a Space Resource with the Claim it nests under', () => {
    const gate = createPluginGate();
    const space = drawingOf('space');
    const outer = gate.claim([space], () => null);
    gate.claim([space, A], () => null, true);
    // Another edit in the same Map nests under the same Claim.
    gate.claim([space, B], () => null, true);
    expect(gate.getState().holders).toEqual([[space], [space, B]]);
    gate.select(A.key);
    expect(gate.getState().holders).toEqual([[space], [space, A]]);
    // Done on the Space Resource waits for the edits inside it.
    outer?.release();
    expect(holds(gate.getState(), space.key)).toBe(true);
    gate.unmount(A.key);
    expect(gate.getState().holders).toEqual([[space], [space, B]]);
    gate.unmount(B.key);
    expect(gate.getState()).toEqual(NO_CLAIMS);
  });

  it('parks and restores the whole nested chain when a containing edit takes the Claim', () => {
    const gate = createPluginGate();
    const space = drawingOf('space');
    gate.claim([space], () => null);
    gate.claim([space, A], () => null, true);
    const seen: (readonly unknown[])[] = [];
    gate.subscribe(() => seen.push(gate.getState().holders));
    gate.claim([C], () => null, true);
    gate.select(A.key);
    gate.select(C.key);
    expect(seen).toEqual([[[C]], [[space], [space, A]], [[C]]]);
    gate.claim([space, B], () => null, true);
    expect(gate.getState().holders).toEqual([[space], [space, B]]);
  });

  it.each([
    {
      how: 'the selected nested edit ends by release',
      end: (gate: PluginGate, nested: Held) => {
        gate.select(A.key);
        nested?.release();
      },
    },
    {
      how: 'the selected nested edit ends by unmount',
      end: (gate: PluginGate) => {
        gate.select(A.key);
        gate.unmount(A.key);
      },
    },
    {
      how: 'the parked nested edit ends by release',
      end: (_gate: PluginGate, nested: Held) => nested?.release(),
    },
    {
      how: 'the parked nested edit ends by unmount',
      end: (gate: PluginGate) => gate.unmount(A.key),
    },
  ])(
    'returns an Open Space Resource’s own Claim once the containing edit ends, where $how',
    ({ end }) => {
      const gate = createPluginGate();
      const space = drawingOf('space');
      const outer = gate.claim([space], () => null);
      const nested = gate.claim([space, A], () => null, true);
      const containing = gate.claim([C], () => null, true);
      end(gate, nested);
      expect(gate.getState().holders).toEqual([[C]]);
      containing?.release();
      expect(gate.getState().holders).toEqual([[space]]);
      outer?.release();
      expect(gate.getState()).toEqual(NO_CLAIMS);
    },
  );

  it.each([
    { how: 'selected', select: true },
    { how: 'parked', select: false },
  ])(
    'nests another edit under an Open Space Resource’s own Claim after the $how edit inside it ends beside a containing edit',
    ({ select }) => {
      const gate = createPluginGate();
      const space = drawingOf('space');
      gate.claim([space], () => null);
      const nested = gate.claim([space, A], () => null, true);
      gate.claim([C], () => null, true);
      if (select) gate.select(A.key);
      nested?.release();
      gate.claim([space, B], () => null, true);
      expect(gate.getState().holders).toEqual([[space], [space, B]]);
    },
  );

  it('parks an edit with a Claim held inside it, keeping the edit open, and returns both once the edit selected over them ends', () => {
    const gate = createPluginGate();
    const inside = drawingOf('inside');
    const other = gate.claim([B], () => null, true);
    const outer = gate.claim([A], () => null, true);
    const nested = gate.claim([A, inside], () => null);
    expect(gate.select(B.key)).toBe(true);
    expect(gate.getState().holders).toEqual([[B]]);
    expect([...gate.sourceEdits().keys()]).toEqual([B.key, A.key]);
    expect(gate.select(A.key)).toBe(true);
    expect(gate.getState().holders).toEqual([[A], [A, inside]]);
    gate.select(B.key);
    other?.release();
    expect(gate.getState().holders).toEqual([[A], [A, inside]]);
    expect([...gate.sourceEdits().keys()]).toEqual([A.key]);
    nested?.release();
    outer?.release();
    expect(gate.getState()).toEqual(NO_CLAIMS);
  });

  it('parks an edit with a Claim held inside it when another drawing takes a Claim to edit', () => {
    const gate = createPluginGate();
    const inside = drawingOf('inside');
    gate.claim([A], () => null, true);
    gate.claim([A, inside], () => null);
    gate.claim([B], () => null, true)?.release();
    expect(gate.getState().holders).toEqual([[A], [A, inside]]);
    expect([...gate.sourceEdits().keys()]).toEqual([A.key]);
    expect(gate.claim([B], () => null, true)).toBeDefined();
    expect(gate.getState().holders).toEqual([[B]]);
    expect([...gate.sourceEdits().keys()]).toEqual([A.key, B.key]);
  });

  it('selects the edit beside one that unmounts with a Claim held inside it', () => {
    const gate = createPluginGate();
    gate.claim([B], () => null, true);
    gate.claim([A], () => null, true);
    gate.claim([A, drawingOf('inside')], () => null);
    gate.unmount(A.key);
    expect(gate.getState().holders).toEqual([[B]]);
    expect([...gate.sourceEdits().keys()]).toEqual([B.key]);
  });

  /**
   * Edits `b`, `a` and `c` begun in that order inside one Space Resource, `a`
   * selected, while that Space Resource runs exclusive work. `settle` ends the
   * work and waits for it.
   */
  const workAroundSelected = () => {
    const gate = createPluginGate();
    const space = drawingOf('space');
    const outer = gate.claim([space], () => null);
    const before = gate.claim([space, B], () => null, true);
    const selected = gate.claim([space, A], () => null, true);
    const after = gate.claim([space, C], () => null, true);
    gate.select(A.key);
    const work = Promise.withResolvers<undefined>();
    const running = outer?.exclusively(() => work.promise);
    return {
      gate,
      space,
      outer,
      before,
      selected,
      after,
      settle: async (): Promise<void> => {
        work.resolve(undefined);
        await running;
      },
      fail: async (): Promise<void> => {
        const cause = new Error('the work failed');
        work.reject(cause);
        await expect(running).rejects.toBe(cause);
      },
    };
  };
  type Work = ReturnType<typeof workAroundSelected>;
  const releaseSelected = ({ selected }: Work): void => selected?.release();
  const unmountSelected = ({ gate }: Work): void => gate.unmount(A.key);

  it.each([
    { how: 'released', ended: 'succeeds', end: releaseSelected, finish: 'settle' },
    { how: 'released', ended: 'fails', end: releaseSelected, finish: 'fail' },
    { how: 'unmounted', ended: 'succeeds', end: unmountSelected, finish: 'settle' },
    { how: 'unmounted', ended: 'fails', end: unmountSelected, finish: 'fail' },
  ] as const)(
    'selects the edit after one $how during exclusive work around it once that work $ended, and none before',
    async ({ end, finish }) => {
      const work = workAroundSelected();
      const { gate, space } = work;
      end(work);
      expect(gate.getState().holders).toEqual([[space]]);
      expect(gate.parked()).toHaveLength(2);
      const seen: (readonly unknown[])[] = [];
      gate.subscribe(() => seen.push(gate.getState().holders));
      await work[finish]();
      // In one step: no listener sees the work settled and no edit selected.
      expect(seen).toEqual([[[space], [space, C]]]);
      expect(gate.getState()).toEqual({
        holders: [[space], [space, C]],
        exclusive: null,
        releasing: [],
      });
      expect([...gate.sourceEdits().keys()]).toEqual([B.key, C.key]);
      expect(gate.parked()).toHaveLength(1);
    },
  );

  it.each([
    { how: 'released', end: ({ after }: Work) => after?.release() },
    { how: 'unmounted', end: ({ gate }: Work) => gate.unmount(C.key) },
  ])(
    'selects the nearest edit still open where the next one is $how during the exclusive work too',
    async ({ end }) => {
      const work = workAroundSelected();
      const { gate, space, settle } = work;
      releaseSelected(work);
      end(work);
      expect(gate.getState().holders).toEqual([[space]]);
      await settle();
      expect(gate.getState().holders).toEqual([[space], [space, B]]);
    },
  );

  it('selects no edit after exclusive work that every edit ended during, leaving the Claim that ran it', async () => {
    const work = workAroundSelected();
    const { gate, space, outer, before, after, settle } = work;
    releaseSelected(work);
    before?.release();
    after?.release();
    await settle();
    expect(gate.getState().holders).toEqual([[space]]);
    expect(gate.editingSource()).toBe(false);
    outer?.release();
    expect(gate.getState()).toEqual(NO_CLAIMS);
  });

  it.each([{ when: 'before' }, { when: 'after' }])(
    'keeps an Open Space Resource’s release asked for $when the selected edit ends during its exclusive work pending for the next edit',
    async ({ when }) => {
      const work = workAroundSelected();
      const { gate, space, outer, before, after, settle } = work;
      if (when === 'before') outer?.release();
      releaseSelected(work);
      if (when === 'after') outer?.release();
      await settle();
      expect(gate.getState()).toEqual({
        holders: [[space], [space, C]],
        exclusive: null,
        releasing: [space.key],
      });
      after?.release();
      expect(gate.getState().holders).toEqual([[space], [space, B]]);
      before?.release();
      expect(gate.getState()).toEqual(NO_CLAIMS);
    },
  );

  it('selects an edit on the containing canvas once exclusive work outlasts the edit inside it, and returns the Open Space Resource’s own Claim after', async () => {
    const gate = createPluginGate();
    const space = drawingOf('space');
    const outer = gate.claim([space], () => null);
    gate.claim([space, A], () => null, true);
    const containing = gate.claim([C], () => null, true);
    gate.select(A.key);
    const work = Promise.withResolvers<undefined>();
    const running = outer?.exclusively(() => work.promise);
    gate.unmount(A.key);
    work.resolve(undefined);
    await running;
    expect(gate.getState().holders).toEqual([[C]]);
    containing?.release();
    expect(gate.getState().holders).toEqual([[space]]);
  });

  it('selects an edit on the containing canvas where the Open Space Resource unmounts during its own exclusive work', async () => {
    const gate = createPluginGate();
    const space = drawingOf('space');
    const outer = gate.claim([space], () => null);
    const nested = gate.claim([space, A], () => null, true);
    gate.claim([C], () => null, true);
    gate.select(A.key);
    const work = Promise.withResolvers<undefined>();
    const running = outer?.exclusively(() => work.promise);
    nested?.release();
    gate.unmount(space.key);
    // Unmounting ends the work at once, before its promise settles.
    expect(gate.getState().holders).toEqual([[C]]);
    work.resolve(undefined);
    await running;
    expect(gate.getState().holders).toEqual([[C]]);
  });

  it.each([
    { how: 'released', end: (_gate: PluginGate, outer: Held) => outer?.release() },
    {
      how: 'unmounted',
      end: (gate: PluginGate, _outer: Held, space: Drawing) => gate.unmount(space.key),
    },
  ])(
    'returns no Claim of an Open Space Resource $how after the edit inside it ended',
    ({ end }) => {
      const gate = createPluginGate();
      const space = drawingOf('space');
      const outer = gate.claim([space], () => null);
      const nested = gate.claim([space, A], () => null, true);
      const containing = gate.claim([C], () => null, true);
      nested?.release();
      end(gate, outer, space);
      expect(gate.getState().holders).toEqual([[C]]);
      containing?.release();
      expect(gate.getState()).toEqual(NO_CLAIMS);
    },
  );

  it('keeps an Open Space Resource’s release pending for another edit inside it begun while its Claim is parked', () => {
    const gate = createPluginGate();
    const space = drawingOf('space');
    const outer = gate.claim([space], () => null);
    const first = gate.claim([space, A], () => null, true);
    const containing = gate.claim([C], () => null, true);
    outer?.release();
    const second = gate.claim([space, B], () => null, true);
    expect(gate.getState()).toEqual({
      holders: [[space], [space, B]],
      exclusive: null,
      releasing: [space.key],
    });
    first?.release();
    containing?.release();
    second?.release();
    expect(gate.getState()).toEqual(NO_CLAIMS);
  });

  it('tells its listeners nothing for a release or unmount that changes nothing', () => {
    const gate = createPluginGate();
    gate.claim([A], () => null, true);
    gate.claim([B], () => null, true);
    const listener = vi.fn();
    gate.subscribe(listener);
    gate.unmount(C.key);
    gate.claim([C], () => null)?.release();
    expect(listener).not.toHaveBeenCalled();
  });

  it('refuses another edit of a Resource whose edit is open, and every Claim but an edit beside one', () => {
    const gate = createPluginGate();
    gate.claim([A], () => null, true);
    gate.claim([B], () => null, true);
    expect(gate.claim([drawingOf('a')], () => null, true)).toBeUndefined();
    expect(gate.claim([C], () => null)).toBeUndefined();
    expect(gate.getState().holders).toEqual([[B]]);
  });

  it('neither selects nor parks while exclusive work runs (ADR 0126)', async () => {
    const gate = createPluginGate();
    gate.claim([A], () => null, true);
    const second = gate.claim([B], () => null, true);
    let finish = (): void => undefined;
    const running = second?.exclusively(() => new Promise<void>((resolve) => (finish = resolve)));
    expect(gate.select(A.key)).toBe(false);
    expect(gate.claim([C], () => null, true)).toBeUndefined();
    finish();
    await running;
    expect(gate.select(A.key)).toBe(true);
  });

  it('protects only owning Maps, every ancestor and all tabs until release', () => {
    const gate = createPluginGate();
    const outer = { ...drawingOf('outer'), mapId: ROOT_MAP };
    const owner = { ...A, mapId: INNER_MAP, title: () => 'Parked' };
    gate.claim([outer], () => null);
    const edit = gate.claim([outer, owner], () => null, true);
    gate.claim([B], () => null, true);
    expect(gate.protectedBy([B.resource])).toBe('Untitled');
    expect(gate.protectedBy(['unrelated', A.resource], INNER_MAP)).toBe('Parked');
    expect(gate.protectedBy([A.resource], OTHER_MAP)).toBeUndefined();
    expect(gate.protectedBy(['outer'], ROOT_MAP)).toBe('Parked');
    expect(gate.protectedBy(['outer'], OTHER_MAP)).toBeUndefined();
    edit?.release();
    expect(gate.protectedBy(['outer', A.resource])).toBeUndefined();
  });
  it('names a Resource whose drawing embeds a parked edit', () => {
    const gate = createPluginGate();
    const space = drawingOf('space');
    gate.claim([space], () => null);
    gate.claim([space, A], () => null, true);
    gate.claim([space, B], () => null, true);
    expect(gate.parked().some((held) => embedsEditor(held, gate.sourceEdits(), 'space'))).toBe(
      true,
    );
  });
});

describe('a plugin surface’s commits on the canvas', () => {
  const DOCUMENT: ResourceDocument = {
    title: 'Figure',
    kind: 'image',
    content: { url: 'https://example.com/a.png' },
  };
  const STORED = `/assets/${'C'.repeat(43)}` as const;
  const hostWith = (
    complete: PluginHost['complete'],
    epoch: { value: number } = { value: 0 },
    report: ObserverErrorReporter = () => undefined,
    assets: PluginHost['assets'] = {},
  ): PluginHost => {
    const gate = createPluginGate();
    return {
      gate,
      // As the canvas reads it: the chain the gate last published.
      get claims() {
        return gate.getState();
      },
      replacementEpoch: () => epoch.value,
      complete,
      report,
      document: (resourceId) => (resourceId === RESOURCE ? DOCUMENT : undefined),
      assets,
    };
  };

  it('answers a settled Edit in the words every refusal is reported in', () => {
    expect(answerOf({ kind: 'completed' })).toBe('completed');
    expect(answerOf({ kind: 'unchanged' })).toBe('unchanged');
    expect(
      reasonOf(answerOf({ kind: 'refused', refusal: { code: 'map-content-invalid' } })),
    ).toMatch(/\S/u);
  });

  it('answers a queued Edit when it settles, and any other at once', async () => {
    let settle: Settle = () => undefined;
    const queued = completeAsAnswer(
      (told) => {
        settle = told;
        return { kind: 'queued' };
      },
      () => undefined,
    );
    settle({ kind: 'refused', refusal: { code: 'space-replaced' } });
    expect(reasonOf(await queued)).toMatch(/\S/u);
    await expect(
      completeAsAnswer(
        () => ({ kind: 'unchanged' }),
        () => undefined,
      ),
    ).resolves.toBe('unchanged');
  });

  it('offers nothing where the canvas may not author the Resource', () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const offered = (operations: PluginOperations) => [operations.commitMap, operations.claim];
    expect(
      offered(pluginSurfaceOperations('ur', RESOURCE, { ...FACTS, authorOnCanvas: false }, host)),
    ).toEqual([undefined, undefined]);
    expect(
      offered(pluginSurfaceOperations('ur', RESOURCE, { ...FACTS, editable: false }, host)),
    ).toEqual([undefined, undefined]);
    expect(pluginSurfaceOperations('ur', RESOURCE, FACTS, undefined)).toEqual({ kind: 'ur' });
  });

  it('commits Map content as one Edit, and refuses a commit kept past a replacement', async () => {
    const complete = vi.fn((): AuthoringResult => ({ kind: 'completed' }));
    const epoch = { value: 3 };
    const operations = pluginSurfaceOperations('ur', RESOURCE, FACTS, hostWith(complete, epoch));
    await expect(operations.commitMap?.({ shape: 'pill' })).resolves.toBe('completed');
    expect(complete).toHaveBeenCalledWith(
      { kind: 'changed-map-content', resourceId: RESOURCE, content: { shape: 'pill' } },
      expect.any(Function),
    );
    epoch.value = 4;
    expect(reasonOf(await operations.commitMap?.({ shape: 'ellipse' }))).toMatch(/\S/u);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('commits a Title as one Edit of the document as it stands, and refuses one whose Resource is gone', async () => {
    const complete = vi.fn((): AuthoringResult => ({ kind: 'completed' }));
    const host = hostWith(complete);
    const operations = pluginSurfaceOperations('image', RESOURCE, FACTS, host);
    await expect(operations.commitTitle?.('Harbour')).resolves.toBe('completed');
    expect(complete).toHaveBeenCalledWith(
      {
        kind: 'edited-resource',
        resourceId: RESOURCE,
        document: { ...DOCUMENT, title: 'Harbour' },
      },
      expect.any(Function),
    );
    const gone = pluginSurfaceOperations(
      'image',
      uuidSchema.parse('00000000-0000-4000-8000-0000000000a3'),
      FACTS,
      host,
    );
    expect(reasonOf(await gone.commitTitle?.('Harbour'))).toMatch(/\S/u);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('commits content as one changed-content Edit', async () => {
    const complete = vi.fn((): AuthoringResult => ({ kind: 'unchanged' }));
    const operations = pluginSurfaceOperations('image', RESOURCE, FACTS, hostWith(complete));
    await expect(operations.commitContent?.({ url: 'https://example.com/b.png' })).resolves.toBe(
      'unchanged',
    );
    expect(complete).toHaveBeenCalledWith(
      {
        kind: 'changed-content',
        resourceId: RESOURCE,
        content: { url: 'https://example.com/b.png' },
      },
      expect.any(Function),
    );
  });

  it('offers the store and picker only where the canvas offers them', () => {
    const operations = pluginSurfaceOperations('image', RESOURCE, FACTS, hostWith(vi.fn()));
    expect(operations.commitStore).toBeUndefined();
    expect(operations.pick).toBeUndefined();
  });

  it('stores and picks while no exclusive work runs, and stores only for that work while it does', async () => {
    const store = vi.fn(() => Promise.resolve(STORED));
    const pick = vi.fn(() => Promise.resolve([new File(['x'], 'x.png')]));
    const host = hostWith(vi.fn(), undefined, undefined, { store, pick });
    const operations = pluginSurfaceOperations('image', RESOURCE, FACTS, host);
    await expect(operations.commitStore?.(new Blob(['a']))).resolves.toBe(STORED);
    await expect(operations.pick?.('image/png')).resolves.toHaveLength(1);
    const held = operations.claim?.(Symbol('drawing'));
    let ownStore: ((bytes: Blob) => Promise<StoreAnswer>) | undefined;
    let finish: () => void = () => undefined;
    const work = held?.exclusively(
      (own) =>
        new Promise<void>((resolve) => {
          ownStore = own.store;
          finish = resolve;
        }),
    );
    expect(refusalOf(await operations.commitStore?.(new Blob(['b'])))).toMatch(/\S/u);
    await expect(operations.pick?.('image/png')).resolves.toEqual([]);
    await expect(ownStore?.(new Blob(['c']))).resolves.toBe(STORED);
    finish();
    await work;
    expect(refusalOf(await ownStore?.(new Blob(['d'])))).toMatch(/\S/u);
    expect(store).toHaveBeenCalledTimes(2);
    expect(pick).toHaveBeenCalledTimes(1);
    held?.release();
  });

  it('withdraws every plain commit while exclusive work runs, and keeps that work’s own live', async () => {
    const complete = vi.fn((): AuthoringResult => ({ kind: 'completed' }));
    const host = hostWith(complete);
    const operations = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    const other = pluginSurfaceOperations(
      'ur',
      uuidSchema.parse('00000000-0000-4000-8000-0000000000a2'),
      FACTS,
      host,
    );
    const held = operations.claim?.(Symbol('drawing'));
    expect(held).toBeDefined();
    let ownMap: ((next: { shape: string }) => Promise<Answer>) | undefined;
    let finish: () => void = () => undefined;
    const work = held?.exclusively(
      (own) =>
        new Promise<void>((resolve) => {
          ownMap = own.map;
          finish = resolve;
        }),
    );
    expect(reasonOf(await other.commitMap?.({ shape: 'pill' }))).toMatch(/\S/u);
    await expect(ownMap?.({ shape: 'pill' })).resolves.toBe('completed');
    finish();
    await work;
    expect(reasonOf(await ownMap?.({ shape: 'diamond' }))).toMatch(/\S/u);
    expect(complete).toHaveBeenCalledTimes(1);
    held?.unmount();
    expect(host.gate.getState()).toEqual(NO_CLAIMS);
  });

  it('completes a surface’s release asked for during its exclusive work once the work settles', async () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const operations = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    const drawing = Symbol('drawing');
    const held = operations.claim?.(drawing);
    let finish: () => void = () => undefined;
    const work = held?.exclusively(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    held?.release();
    expect(operations.claimHolder?.(drawing)).toBe('this-drawing');
    finish();
    await work;
    expect(operations.claimHolder?.(drawing)).toBe('none');
    expect(host.gate.getState()).toEqual(NO_CLAIMS);
  });

  it('answers refused, and reports, when the Edit throws', async () => {
    const report = vi.fn();
    const broke = new Error('derivation broke');
    const answer = await completeAsAnswer(() => {
      throw broke;
    }, report);
    expect(reasonOf(answer)).toMatch(/\S/u);
    expect(report).toHaveBeenCalledWith(broke);
  });

  it('commits the exclusive work’s own Edits through the gate’s admission, and no plain one', async () => {
    const admitted: boolean[] = [];
    const host = hostWith((): AuthoringResult => {
      admitted.push(!host.gate.withdraws());
      return { kind: 'completed' };
    });
    const operations = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    let ownMap: ((next: { shape: string }) => Promise<Answer>) | undefined;
    let finish: () => void = () => undefined;
    const work = operations.claim?.(Symbol('drawing'))?.exclusively(
      (own) =>
        new Promise<void>((resolve) => {
          ownMap = own.map;
          finish = resolve;
        }),
    );
    await expect(ownMap?.({ shape: 'pill' })).resolves.toBe('completed');
    expect(admitted).toEqual([true]);
    finish();
    await work;
  });

  it('offers no commit and no Claim while exclusive work runs, and says the surface is withdrawn', () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const running = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    void running.claim?.(Symbol('drawing'))?.exclusively(() => new Promise<void>(() => undefined));
    const other = pluginSurfaceOperations(
      'ur',
      uuidSchema.parse('00000000-0000-4000-8000-0000000000a2'),
      FACTS,
      host,
    );
    expect(other.commitMap).toBeUndefined();
    expect(other.claim).toBeUndefined();
    expect(other.withdrawn).toBe(true);
  });

  it('offers another Resource nothing while one holds a Claim, and another drawing of the held Resource no Claim', () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const drawing = Symbol('drawing');
    const held = pluginSurfaceOperations('markdown', RESOURCE, FACTS, host).claim?.(drawing);
    expect(held).toBeDefined();
    const OTHER = uuidSchema.parse('00000000-0000-4000-8000-0000000000a3');
    const other = pluginSurfaceOperations('markdown', OTHER, FACTS, host);
    expect(other.commitMap).toBeUndefined();
    expect(other.claim).toBeUndefined();
    const again = pluginSurfaceOperations('markdown', RESOURCE, FACTS, host);
    expect(again.commitContent).toBeTypeOf('function');
    expect(again.claimHolder?.(drawing)).toBe('this-drawing');
    const second = Symbol('second drawing');
    expect(again.claimHolder?.(second)).toBe('another-drawing');
    expect(again.claim?.(second)).toBeUndefined();
    held?.release();
    expect(pluginSurfaceOperations('markdown', OTHER, FACTS, host).commitMap).toBeTypeOf(
      'function',
    );
  });

  it('names a protected draft by its qualified short Title', () => {
    let parent = 'Parent\nMore';
    const host = hostWith(() => ({ kind: 'completed' }));
    pluginSurfaceOperations('markdown', RESOURCE, FACTS, {
      ...host,
      mapId: ROOT_MAP,
      within: () => parent,
      document: () => ({ ...DOCUMENT, title: 'Note\nMore' }),
    }).claim?.(Symbol(), { sourceEdit: true });
    expect(host.gate.protectedBy([RESOURCE])).toBe('Parent… / Note…');
    parent = 'Renamed';
    expect(host.gate.protectedBy([RESOURCE])).toBe('Renamed / Note…');
  });

  it('names a protected draft by its Title on a canvas that names no Map', () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    pluginSurfaceOperations('markdown', RESOURCE, FACTS, host).claim?.(Symbol(), {
      sourceEdit: true,
    });
    expect(host.gate.protectedBy([RESOURCE])).toBe('Figure');
  });

  it('offers another Resource Open, Close and a Claim to edit beside an open edit, and the parked one a way back (ADR 0193)', () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const first = Symbol('first');
    const held = pluginSurfaceOperations('markdown', RESOURCE, FACTS, host).claim?.(first, {
      sourceEdit: true,
    });
    expect(held).toBeDefined();
    const OTHER = uuidSchema.parse('00000000-0000-4000-8000-0000000000a3');
    const other = pluginSurfaceOperations('markdown', OTHER, FACTS, host);
    expect(other.claim).toBeUndefined();
    expect(other.commitContent).toBeUndefined();
    expect(other.commitMap).toBeTypeOf('function');
    expect(other.commitTitle).toBeUndefined();
    const second = Symbol('second');
    expect(other.claimSourceEdit?.(second)).toBeDefined();
    // The first edit is parked: offered Open and Close (ADR 0203), no other
    // commit, and a way back.
    const parked = pluginSurfaceOperations('markdown', RESOURCE, FACTS, host);
    expect(parked.commitContent).toBeUndefined();
    expect(parked.commitMap).toBeTypeOf('function');
    expect(parked.claimHolder?.(first)).toBe('none');
    expect(parked.selectEdit?.(first)).toBe(true);
    expect(pluginSurfaceOperations('markdown', RESOURCE, FACTS, host).commitContent).toBeTypeOf(
      'function',
    );
    // No Claim to edit where no edit is open, nor on a canvas that may not author.
    expect(
      pluginSurfaceOperations('markdown', OTHER, { ...FACTS, editable: false }, host)
        .claimSourceEdit,
    ).toBeUndefined();
    host.gate.unmount(first);
    host.gate.unmount(second);
    expect(pluginSurfaceOperations('markdown', OTHER, FACTS, host).claimSourceEdit).toBeUndefined();
  });

  it('refuses Edit on the canvas around a nested edit while exclusive work runs, and offers it again after (ADR 0126)', async () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const space = drawingOf('space');
    host.gate.claim([space], () => null);
    const nested = host.gate.claim([space, A], () => null, true);
    const around = { authorOnCanvas: false, editable: true, besideNestedEdit: true };
    const operations = () => pluginSurfaceOperations('markdown', RESOURCE, around, host);
    const kept = operations();
    expect(kept.claimSourceEdit).toBeTypeOf('function');
    const drawing = Symbol('around');
    const held = host.gate.getState().holders;
    let finish = (): void => undefined;
    const running = nested?.exclusively(() => new Promise<void>((resolve) => (finish = resolve)));
    expect(operations().claimSourceEdit).toBeUndefined();
    expect(operations().withdrawn).toBe(true);
    expect(kept.claimSourceEdit?.(drawing)).toBeUndefined();
    expect(host.gate.getState().holders).toEqual(held);
    finish();
    await running;
    expect(operations().claimSourceEdit?.(drawing)).toBeDefined();
    expect(host.gate.getState().holders).toEqual([
      [expect.objectContaining({ resource: RESOURCE, key: drawing })],
    ]);
  });

  it('offers every Resource around a nested edit Edit alone, and the one that takes the Claim the commits its Save needs (ED-37)', () => {
    const host = hostWith(() => ({ kind: 'completed' }), undefined, undefined, {
      store: () => Promise.resolve(STORED),
    });
    const space = drawingOf('space');
    host.gate.claim([space], () => null);
    host.gate.claim([space, A], () => null, true);
    const around = { authorOnCanvas: false, editable: true, besideNestedEdit: true };
    const OTHER = uuidSchema.parse('00000000-0000-4000-8000-0000000000a3');
    const commits = (resourceId: typeof RESOURCE) => {
      const offered = pluginSurfaceOperations('markdown', resourceId, around, host);
      return [offered.commitContent, offered.commitMap, offered.commitStore].map(
        (commit) => commit !== undefined,
      );
    };
    const editAlone = (resourceId: typeof RESOURCE) => {
      const { commitTitle, pick, claim, claimSourceEdit } = pluginSurfaceOperations(
        'markdown',
        resourceId,
        around,
        host,
      );
      expect([commitTitle, pick, claim]).toEqual([undefined, undefined, undefined]);
      expect(claimSourceEdit).toBeTypeOf('function');
      expect(commits(resourceId)).toEqual([false, false, false]);
      return claimSourceEdit;
    };
    editAlone(OTHER);
    expect(editAlone(RESOURCE)?.(Symbol('around'))).toBeDefined();
    expect(commits(RESOURCE)).toEqual([true, true, true]);
    editAlone(OTHER);
  });

  it('tells a Space Resource of a source edit in the Map it draws, selected or parked, until it ends', () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const SPACE_RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-0000000000b1');
    const space = { resource: SPACE_RESOURCE, key: Symbol('space') };
    const around = { authorOnCanvas: false, editable: true, besideNestedEdit: true };
    const inside = (facts = around) =>
      pluginSurfaceOperations('space', SPACE_RESOURCE, facts, host).sourceEditInside;
    host.gate.claim([space], () => null);
    expect(inside()).toBe(false);
    const nested = host.gate.claim([space, A], () => null, true);
    expect(inside()).toBe(true);
    // Whatever withdraws the surface's commits, the edit inside is still told of.
    expect(inside({ ...around, besideNestedEdit: false })).toBe(true);
    expect(pluginSurfaceOperations('markdown', RESOURCE, around, host).sourceEditInside).toBe(
      false,
    );
    host.gate.claim([B], () => null, true);
    expect(inside()).toBe(true);
    nested?.release();
    expect(inside()).toBe(false);
  });

  /**
   * The Space plugin passes its Claim to the Map embedding, and a Resource
   * drawn inside it nests its own under that one (ADR 0142): an Image's Replace there runs as exclusive work under the inner
   * Claim, so every composed Space is withdrawn while it runs, a commit the
   * Space Resource kept from before answers refused and changes nothing, the
   * replacement lands, and the outer Claim holds until the inner one ends.
   */
  it('nests an Image’s Replace inside a Space Resource’s Claim, withdrawing the Space’s kept commits until it ends', async () => {
    const SPACE_RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-0000000000b1');
    const OTHER_SPACE_RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-0000000000b2');
    const complete = vi.fn((): AuthoringResult => ({ kind: 'completed' }));
    const host = hostWith(complete);
    const space = pluginSurfaceOperations('space', SPACE_RESOURCE, FACTS, host);
    // Kept by the Space plugin before the Claim: the chooser's select and Close.
    const keptSelect = space.commitContent;
    const keptClose = space.commitMap;
    const spaceDrawing = { resource: SPACE_RESOURCE, key: Symbol('space drawing') };
    const outer = space.claim?.(spaceDrawing.key);
    expect(outer).toBeDefined();

    // The Image inside the embedding is drawn on a host embedded in the Space Resource's drawing.
    const inside: PluginHost = {
      ...host,
      get claims() {
        return host.gate.getState();
      },
      embeddedIn: [spaceDrawing],
    };
    const image = pluginSurfaceOperations('image', RESOURCE, FACTS, inside);
    expect(image.claim).toBeTypeOf('function');
    const imageDrawing = { resource: RESOURCE, key: Symbol('image drawing') };
    const inner = image.claim?.(imageDrawing.key);
    expect(inner).toBeDefined();
    expect(host.gate.getState().holders).toEqual([[spaceDrawing], [spaceDrawing, imageDrawing]]);

    let replace: ((next: { url: string }) => Promise<Answer>) | undefined;
    let finish: () => void = () => undefined;
    const work = inner?.exclusively(
      (own) =>
        new Promise<void>((resolve) => {
          replace = own.content;
          finish = resolve;
        }),
    );
    // Every composed Space is withdrawn while the Replace runs.
    for (const resourceId of [SPACE_RESOURCE, OTHER_SPACE_RESOURCE]) {
      const drawn = pluginSurfaceOperations('space', resourceId, FACTS, host);
      expect(drawn.withdrawn).toBe(true);
      expect(drawn.commitContent).toBeUndefined();
    }
    const other = '00000000-0000-4000-8000-0000000000c2';
    expect(reasonOf(await keptSelect?.({ spaceId: other, map: other, graph: other }))).toMatch(
      /\S/u,
    );
    expect(reasonOf(await keptClose?.({ open: false }))).toMatch(/\S/u);
    expect(complete).not.toHaveBeenCalled();
    // Asked to release while the inner one runs, the outer Claim holds until
    // the inner one ends: the host completes the release then.
    outer?.release();
    expect(host.gate.getState().releasing).toEqual([spaceDrawing.key]);
    expect(host.gate.getState().holders).toEqual([[spaceDrawing], [spaceDrawing, imageDrawing]]);

    await expect(replace?.({ url: 'https://example.com/b.png' })).resolves.toBe('completed');
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith(
      {
        kind: 'changed-content',
        resourceId: RESOURCE,
        content: { url: 'https://example.com/b.png' },
      },
      expect.any(Function),
    );
    finish();
    await work;
    inner?.release();
    expect(host.gate.getState()).toEqual(NO_CLAIMS);
  });

  /** An asset store recording what it stored, and a picker answering one file. */
  const recordingAssets = () => {
    const stored: Blob[] = [];
    const picked = [new File(['x'], 'x.txt')];
    const assets: NonNullable<PluginHost['assets']> = {
      store: (bytes) => {
        stored.push(bytes);
        return Promise.resolve(`/assets/${'A'.repeat(43)}` as const);
      },
      pick: () => Promise.resolve(picked),
    };
    return { assets, stored, picked };
  };

  it('offers the asset store and the picker where it offers commits, and neither elsewhere', async () => {
    const { assets, stored, picked } = recordingAssets();
    const host = Object.assign(
      hostWith(() => ({ kind: 'completed' })),
      { assets },
    );
    const operations = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);

    await expect(operations.commitStore?.(new Blob(['a']))).resolves.toBe(
      `/assets/${'A'.repeat(43)}`,
    );
    await expect(operations.pick?.('*/*')).resolves.toEqual(picked);
    expect(stored).toHaveLength(1);
    const bare = pluginSurfaceOperations('ur', RESOURCE, { ...FACTS, editable: false }, host);
    expect([bare.commitStore, bare.pick]).toEqual([undefined, undefined]);
  });

  it('withdraws storing and picking while exclusive work runs, and keeps that work’s own store live', async () => {
    const { assets, stored } = recordingAssets();
    const host = Object.assign(
      hostWith(() => ({ kind: 'completed' })),
      { assets },
    );
    const operations = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    const kept = pluginSurfaceOperations(
      'ur',
      uuidSchema.parse('00000000-0000-4000-8000-0000000000a2'),
      FACTS,
      host,
    );
    const held = operations.claim?.(Symbol('drawing'));
    let ownStore: PluginOperations['commitStore'];
    let finish: () => void = () => undefined;
    const work = held?.exclusively(
      (own) =>
        new Promise<void>((resolve) => {
          ownStore = own.store;
          finish = resolve;
        }),
    );

    const during = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    expect([during.commitStore, during.pick]).toEqual([undefined, undefined]);
    await expect(kept.commitStore?.(new Blob(['kept']))).resolves.toHaveProperty('refused');
    await expect(kept.pick?.('*/*')).resolves.toEqual([]);
    await expect(ownStore?.(new Blob(['own']))).resolves.toBe(`/assets/${'A'.repeat(43)}`);
    expect(stored).toHaveLength(1);

    finish();
    await work;
    await expect(ownStore?.(new Blob(['late']))).resolves.toHaveProperty('refused');
    expect(stored).toHaveLength(1);
  });

  it('says which drawing holds a Claim, and reports what its plugin throws while drawing', () => {
    const report = vi.fn();
    const host = hostWith(() => ({ kind: 'completed' }), { value: 2 }, report);
    const drawing = Symbol('drawing');
    const elsewhere = Symbol('elsewhere');
    expect(pluginSurfaceOperations('ur', RESOURCE, FACTS, host).claimHolder?.(drawing)).toBe(
      'none',
    );
    pluginSurfaceOperations('ur', RESOURCE, FACTS, host).claim?.(drawing);
    const held = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    expect(held.claimHolder?.(drawing)).toBe('this-drawing');
    expect(held.claimHolder?.(elsewhere)).toBe('another-drawing');
    expect(held.epoch).toBe(2);
    const thrown = new Error('drawing broke');
    held.onFailure?.(thrown);
    expect(report).toHaveBeenCalledWith(thrown);
    // A surface that may not be authored still reports what it throws.
    const bare = pluginSurfaceOperations('ur', RESOURCE, { ...FACTS, editable: false }, host);
    bare.onFailure?.(thrown);
    expect(report).toHaveBeenCalledTimes(2);
  });

  it('offers a Space Resource no Close while a source edit runs in the Map it draws', async () => {
    const SPACE_RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-0000000000b1');
    const complete = vi.fn((): AuthoringResult => ({ kind: 'completed' }));
    const host = hostWith(complete);
    const space = pluginSurfaceOperations('space', SPACE_RESOURCE, FACTS, host);
    // Kept by the Space plugin from before the edit began.
    const keptClose = space.commitMap;
    const spaceDrawing = { resource: SPACE_RESOURCE, key: Symbol('space drawing') };
    space.claim?.(spaceDrawing.key);
    const inside: PluginHost = {
      ...host,
      get claims() {
        return host.gate.getState();
      },
      embeddedIn: [spaceDrawing],
    };
    const edit = pluginSurfaceOperations('markdown', RESOURCE, FACTS, inside).claim?.(
      Symbol('note drawing'),
      { sourceEdit: true },
    );
    expect(edit).toBeDefined();

    const during = pluginSurfaceOperations('space', SPACE_RESOURCE, FACTS, host);
    expect(during.commitMap).toBeUndefined();
    // Its view choice stays, so the Graph it shows can still change (ED-83).
    expect(during.commitContent).toBeTypeOf('function');
    expect(reasonOf(await keptClose?.({ open: false }))).toMatch(/\S/u);
    expect(complete).not.toHaveBeenCalled();

    edit?.release();
    expect(pluginSurfaceOperations('space', SPACE_RESOURCE, FACTS, host).commitMap).toBeTypeOf(
      'function',
    );
    expect(await keptClose?.({ open: false })).toBe('completed');
  });

  it('names the tab to close when a kept Close of a Space Resource around an edit is refused', async () => {
    const SPACE_RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-0000000000b1');
    const complete = vi.fn((): AuthoringResult => ({ kind: 'completed' }));
    const host: PluginHost = { ...hostWith(complete), mapId: ROOT_MAP };
    const space = pluginSurfaceOperations('space', SPACE_RESOURCE, FACTS, host);
    const keptClose = space.commitMap;
    const spaceDrawing = { resource: SPACE_RESOURCE, key: Symbol('space drawing') };
    space.claim?.(spaceDrawing.key);
    const inside: PluginHost = {
      ...host,
      mapId: INNER_MAP,
      get claims() {
        return host.gate.getState();
      },
      embeddedIn: [spaceDrawing],
    };
    pluginSurfaceOperations('markdown', RESOURCE, FACTS, inside).claim?.(Symbol('note drawing'), {
      sourceEdit: true,
    });
    expect(reasonOf(await keptClose?.({ open: false }))).toBe('Close the “Figure” tab first.');
    expect(complete).not.toHaveBeenCalled();
  });

  it('grants one Claim across two drawings of one Resource, which unmounting the other keeps', () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const first = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    const second = pluginSurfaceOperations('ur', RESOURCE, FACTS, host);
    const firstDrawing = Symbol('first');
    const secondDrawing = Symbol('second');
    const held = first.claim?.(firstDrawing);
    expect(held).toBeDefined();
    expect(second.claim?.(secondDrawing)).toBeUndefined();
    expect(second.claimHolder?.(secondDrawing)).toBe('another-drawing');
    expect(first.claimHolder?.(firstDrawing)).toBe('this-drawing');
    host.gate.unmount(secondDrawing);
    expect(first.claimHolder?.(firstDrawing)).toBe('this-drawing');
    held?.unmount();
    expect(second.claimHolder?.(secondDrawing)).toBe('none');
  });

  it('takes a Claim to edit for the drawing on this canvas', () => {
    const host = hostWith(() => ({ kind: 'completed' }));
    const drawing = Symbol('drawing');
    const held = pluginSurfaceOperations('markdown', RESOURCE, FACTS, host).claim?.(drawing, {
      sourceEdit: true,
    });
    expect(host.gate.sourceEdits()).toEqual(new Map([[drawing, true]]));
    held?.release();
    pluginSurfaceOperations('markdown', RESOURCE, FACTS, host).claim?.(drawing);
    expect(host.gate.sourceEdits().size).toBe(0);
  });
});
