import type {
  CanvasInteraction,
  CanvasNodesAndEdges,
  PendingCanvasProjection,
} from './canvas-projection';
import type { PlacementRenderingState } from './placement-rendering-result';

/** What the canvas draws, given the placement and whether Resources are on screen. */
export type CanvasContent =
  | { readonly kind: 'failure'; readonly error: Error }
  | { readonly kind: 'resources' }
  | { readonly kind: 'placeholder' };

/**
 * A pending placement is not by itself a reason to blank the canvas. Once Resources
 * are on the canvas the editor owns those positions outright, so they are the
 * current state rather than a stale copy of whatever is being recomputed —
 * and taking them away mid-recompute would interrupt a drag. Navigating to
 * another Map is the case that does clear them, which is why that is the
 * editor's decision and not this one.
 */
export function canvasContent(
  placement: PlacementRenderingState,
  hasResourcesOnCanvas: boolean,
): CanvasContent {
  if (placement.kind === 'failed') return { kind: 'failure', error: placement.error };
  if (hasResourcesOnCanvas) return { kind: 'resources' };
  return { kind: 'placeholder' };
}

export function projectReadyCanvas(
  placement: PlacementRenderingState,
  projection: Pick<PendingCanvasProjection, 'project'>,
  interaction: CanvasInteraction,
): CanvasNodesAndEdges | null {
  return placement.kind === 'ready'
    ? projection.project(placement.strategyGraph, interaction)
    : null;
}
