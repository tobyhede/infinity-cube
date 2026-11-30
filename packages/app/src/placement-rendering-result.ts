import type { LayoutStrategy, LayoutStrategyGraph } from '@project/graph';

export type PlacementRenderingState =
  | { readonly kind: 'pending' }
  | { readonly kind: 'ready'; readonly strategyGraph: LayoutStrategyGraph }
  | { readonly kind: 'failed'; readonly error: Error };

export interface PlacementRenderingResult {
  readonly input: LayoutStrategyGraph;
  readonly strategy: LayoutStrategy;
  readonly state: Exclude<PlacementRenderingState, { readonly kind: 'pending' }>;
}

const PENDING: PlacementRenderingState = { kind: 'pending' };

export function placementResult(
  result: PlacementRenderingResult | null,
  input: LayoutStrategyGraph,
  strategy: LayoutStrategy,
): PlacementRenderingState {
  return result?.input === input && result.strategy === strategy ? result.state : PENDING;
}
