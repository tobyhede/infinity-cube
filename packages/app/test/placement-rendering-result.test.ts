import type { LayoutStrategy, LayoutStrategyGraph } from '@project/graph';
import { describe, expect, it } from 'vitest';
import { placementResult, type PlacementRenderingResult } from '../src/placement-rendering-result';

const input: LayoutStrategyGraph = { resources: [], edges: [] };
const strategy: LayoutStrategy = (graph) => Promise.resolve(graph);
const ready: PlacementRenderingResult = {
  input,
  strategy,
  state: { kind: 'ready', strategyGraph: input },
};
const failed: PlacementRenderingResult = {
  input,
  strategy,
  state: { kind: 'failed', error: new Error('layout failed') },
};

describe('placement result', () => {
  it('returns a settled result unchanged for the current input and strategy', () => {
    expect(placementResult(ready, input, strategy)).toBe(ready.state);
    expect(placementResult(failed, input, strategy)).toBe(failed.state);
  });

  it('reports pending while there is no current result', () => {
    const otherStrategy: LayoutStrategy = (graph) => Promise.resolve(graph);
    expect(placementResult(null, input, strategy)).toEqual({ kind: 'pending' });
    expect(placementResult(ready, { ...input }, strategy)).toEqual({ kind: 'pending' });
    expect(placementResult(ready, input, otherStrategy)).toEqual({ kind: 'pending' });
  });

  it('returns the same pending state for an unchanged request', () => {
    const pending = placementResult(null, input, strategy);
    expect(placementResult(null, input, strategy)).toBe(pending);
  });
});
