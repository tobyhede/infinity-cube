import { useEffect, useMemo, useState } from 'react';
import { positionedStrategy, type LayoutStrategyGraph, type Placement } from '@project/graph';

import {
  placementResult,
  type PlacementRenderingResult,
  type PlacementRenderingState,
} from './placement-rendering-result';

function toError(reason: unknown): Error {
  return reason instanceof Error ? reason : new Error(String(reason));
}

/**
 * Resolve a Map's positioned strategy over its own placement.
 *
 * `placement` is the one source of geometry — the selected Map's own
 * positions, or a resize draft's rect layered over them — and the positioned
 * strategy is built from it here rather than taken as a second argument: a
 * caller that also built one from the same placement could only agree with
 * this or be stale. Keyed on `placement`'s identity, which every caller
 * memoises on the selected Map, so an ordinary drag frame — which moves
 * nothing in the working snapshot until it settles — does not rebuild the
 * strategy and does not re-run layout.
 */
export function usePlacementRendering(
  strategyGraph: LayoutStrategyGraph,
  placement: Placement,
): PlacementRenderingState {
  const [result, setResult] = useState<PlacementRenderingResult | null>(null);
  const strategy = useMemo(() => positionedStrategy(placement), [placement]);

  useEffect(() => {
    let current = true;
    void Promise.resolve()
      .then(() => strategy(strategyGraph))
      .then((placed) => {
        if (current) {
          setResult({
            input: strategyGraph,
            strategy,
            state: { kind: 'ready', strategyGraph: placed },
          });
        }
      })
      .catch((reason: unknown) => {
        if (current) {
          setResult({
            input: strategyGraph,
            strategy,
            state: { kind: 'failed', error: toError(reason) },
          });
        }
      });
    return () => {
      current = false;
    };
  }, [strategyGraph, strategy]);

  return placementResult(result, strategyGraph, strategy);
}
