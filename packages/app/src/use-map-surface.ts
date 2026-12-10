import { useMemo, useSyncExternalStore } from 'react';
import type { ComposedApp } from './compose-app';
import { useCanvasRendering } from './canvas-rendering';
import type { MapSurface } from './map-surface';
import { useAnySpaceReplacingImage } from './open-spaces-context';
import { useAuthoringAvailability } from './use-authoring-availability';
import { useEditingSource, useExclusiveRunning } from './plugin-host/plugin-gate-context';
import { nextResourceTitle } from './titles';

import { mapSurfaceFacts } from './map-surface-facts';

export { renderedFacts } from './map-surface-facts';

/** The same projection and availability for every drawing of a Map. */
export function useMapSurface(
  app: ComposedApp,
  surface: MapSurface,
  facts: {
    readonly presenting: boolean;
    readonly spaceOnCanvas: boolean;
  },
) {
  const state = useSyncExternalStore(surface.authoring.subscribe, surface.authoring.getState);
  // Exclusive work behind this drawing's composition's gate holds it, as it
  // holds every composed Space through the open set (ADR 0126, ADR 0142).
  const ownReplacement = useExclusiveRunning(app.pluginGate);
  const anyReplacement = useAnySpaceReplacingImage();
  // A source edit's Claim behind this drawing's composition's gate holds its
  // Map and withdraws Full View (ADR 0192; `SpaceApp.test.tsx`, "holds leaving
  // the Map and withdraws Full View until the edit ends, and keeps Graphs live").
  const editingSource = useEditingSource(app.pluginGate);
  // The Space Authoring state an Edit mints from, rather than the surface's
  // copy, which lags until the surface observes the Space
  // (`use-map-surface.test.tsx`, "commits no title other than the one an Edit
  // would mint").
  const { working } = useSyncExternalStore(app.authoring.subscribe, app.authoring.getState).session;
  const newResourceTitle = useMemo(() => nextResourceTitle(working), [working]);
  const view = surface.view();
  const canvasRendering = useCanvasRendering(surface.adapter, {
    projection: view.projection,
    mapPlacement: view.mapPlacement,
    activeGraphId: surface.context().graphId,
  });
  const availability = useAuthoringAvailability(
    mapSurfaceFacts(facts, canvasRendering, { ownReplacement, anyReplacement, editingSource }),
    state.replacementEpoch,
  );
  const offered = surface.availability(availability.availability);
  return { view, newResourceTitle, canvasRendering, ...availability, availability: offered };
}

/** What one drawing of a Map reads off its surface in a render. */
export type MapSurfaceReading = ReturnType<typeof useMapSurface>;
