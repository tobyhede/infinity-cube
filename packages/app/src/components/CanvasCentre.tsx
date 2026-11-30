import { useEffect } from 'react';
import { useStoreApi } from '@xyflow/react';
import type { MapPosition } from '@project/core';
import { canvasCentreAnchor } from '../canvas-centre-anchor';

/** Where a Resource created from a menu or a keystroke lands, in flow coordinates. */
export type VisibleCentre = () => MapPosition;

/**
 * Reports where the middle of the visible canvas currently is.
 *
 * A Resource created from the Command Dock lands at the centre of what the
 * author is looking at, and the Dock is not inside the flow. So the answer has
 * to be *readable* from outside, and it has to be read at the moment of the
 * gesture rather than at any earlier render — an author may have panned since.
 *
 * Hence a getter handed upwards rather than a value: this component subscribes
 * to nothing and re-renders never. `useStoreApi` reads React Flow's store on
 * demand, where the pane's measured size and the live viewport transform both
 * already are — the same store the opening camera reads, rather than a second
 * measurement of the same DOM that could disagree with it.
 *
 * **Do not derive the centre through `screenToFlowPosition`.** It is the right
 * call wherever a client point exists — `SpaceCanvas` uses it for exactly that
 * — but the centre of the viewport is not such a point: reaching it means
 * measuring the pane with `getBoundingClientRect`, and that measurement
 * disagrees with the store — the store's `width`/`height` come from
 * `offsetWidth` and `offsetHeight` with React Flow's own `500` fallback, while
 * the rect is live and transform-affected.
 *
 * It is a component only because a hook needs somewhere to live inside
 * `ReactFlowProvider`. It draws nothing.
 *
 * **Not a camera.** It issues no command and moves nothing: creating
 * a Resource leaves the viewport exactly where it was, which is what makes the
 * centre the right place to put one.
 */
export function CanvasCentre({ report }: { report: (centre: VisibleCentre | null) => void }) {
  const store = useStoreApi();

  useEffect(() => {
    report(() => canvasCentreAnchor(store.getState()));
    // Withdrawn on the way out, because the reader outlives the reporter. This
    // component is inside the canvas's `resources` branch — it needs React Flow's
    // store — and the creation gestures that read the centre are outside it. A
    // placement failure or a Space replaced under the canvas unmounts this and
    // would leave them holding a getter closed over
    // an unmounted provider's store, which is not a viewport and must not answer
    // as one. `App` falls back to the origin, exactly as it does before the first
    // report.
    return () => report(null);
  }, [report, store]);

  return null;
}
