import { describe, expect, it } from 'vitest';
import {
  claim,
  editOpenOn,
  NO_CLAIMS,
  type ClaimChain,
  type Drawing,
} from '../src/plugin-host/claim-chain';
import { settleEdits, type SourceEdits } from '../src/plugin-host/source-edits';

const drawing = (resource: string): Drawing => ({ resource, key: Symbol(resource) });
const heading = (d: Drawing): ClaimChain => claim(NO_CLAIMS, [d]) ?? NO_CLAIMS;

describe('the source edits open in the Editor Drawer (ADR 0193)', () => {
  const [a, b, c] = [drawing('a'), drawing('b'), drawing('c')];
  const edits = new Map([a, b, c].map(({ key }) => [key, true as const]));

  it.each([
    { case: 'the first of three ended', ended: a, selects: b },
    { case: 'the middle of three ended', ended: b, selects: c },
    { case: 'the last of three ended', ended: c, selects: b },
  ])('selects the edit beside the selected one where $case', ({ ended, selects }) => {
    const parked = new Map(
      [a, b, c].filter((each) => each !== ended).map((each) => [each.key, heading(each)]),
    );
    const prior: SourceEdits = { chain: heading(ended), parked, edits, suspended: [], ended: null };
    const settled = settleEdits(prior, NO_CLAIMS);
    expect(settled.chain.holders.map((held) => held.at(-1)?.resource)).toEqual([selects.resource]);
    expect([...settled.parked.keys()]).not.toContain(selects.key);
    expect([...settled.edits.keys()]).not.toContain(ended.key);
  });

  it('keeps the parked chains and edits it was given where nothing ended', () => {
    const prior: SourceEdits = {
      chain: heading(a),
      parked: new Map([[b.key, heading(b)]]),
      edits: new Map([a, b].map(({ key }) => [key, true as const])),
      suspended: [],
      ended: null,
    };
    const settled = settleEdits(prior, prior.chain);
    expect(settled.parked).toBe(prior.parked);
    expect(settled.edits).toBe(prior.edits);
  });

  it('finds an edit open on another drawing of the Resource, in any chain', () => {
    const again = drawing('a');
    expect(editOpenOn([NO_CLAIMS, heading(a)], edits, again)).toBe(true);
    expect(editOpenOn([heading(a)], edits, a)).toBe(false);
    expect(editOpenOn([heading(a)], new Map(), again)).toBe(false);
  });
});
