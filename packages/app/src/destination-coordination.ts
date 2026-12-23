import type { ResourceId, SpaceSnapshot } from '@project/core';
import { resolveProductDestinationInSnapshot, type ProductDestination } from '@project/http';
import type { Space } from '@project/graph';
import type { ComposedApp } from './compose-app';
import { destinationOpening, type DestinationOpening } from './destination-opening';
import { resolveMap } from './map-resolution';
import { openingGraphId, type NavigationAddress } from './navigation';

export type DestinationRestoration =
  | { readonly kind: 'opening'; readonly opening: DestinationOpening }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ignored' };

/** Resolve one browser location into the complete application opening it names. */
export function destinationRestoration(
  space: Space,
  snapshot: SpaceSnapshot,
  pathname: string,
): DestinationRestoration {
  const resolution = resolveProductDestinationInSnapshot(snapshot, pathname);
  if (resolution.kind === 'unresolved') return { kind: 'not-found' };
  if (resolution.kind !== 'resolved') return { kind: 'ignored' };
  return { kind: 'opening', opening: destinationOpening(space, resolution.destination) };
}

/** Resolve an address that keeps the current Map on the canvas, without presenting. */
export function sameMapOpening(app: ComposedApp, pathname: string): DestinationOpening | null {
  const restoration = destinationRestoration(
    app.currentSpace(),
    app.authoring.getState().session.working,
    pathname,
  );
  if (
    restoration.kind !== 'opening' ||
    restoration.opening.presentationResourceId !== null ||
    restoration.opening.selection !== app.navigation.getState().selectedMapId
  ) {
    return null;
  }
  return restoration.opening;
}

/**
 * What the browser should do about the position the application is at.
 *
 * Three outcomes. Comparing the position against the location makes "the
 * browser is already showing this" sayable as `none`, and that is what lets
 * `popstate` move Navigation without the move pushing an entry
 * over the one the browser just navigated to.
 */
export type DestinationSync =
  | { readonly kind: 'none' }
  | { readonly kind: 'push'; readonly destination: ProductDestination }
  | { readonly kind: 'replace'; readonly destination: ProductDestination };

/**
 * Everything one sync decision is taken from. Pure: no `window`, no History
 * API, and no state of its own — the caller holds the address it last synced to
 * and passes it back in.
 */
export interface DestinationSyncInput {
  readonly space: Space;
  readonly snapshot: SpaceSnapshot;
  /** The browser location as it stands now, read by the caller. */
  readonly pathname: string;
  /** The position the application is at now. */
  readonly position: AddressedPosition;
  /**
   * The address the browser was last synced to. An address and not a position,
   * because only the address decides push from replace — a caller holding a
   * whole position passes it and the extra field is simply not read.
   */
  readonly synced: NavigationAddress;
}

/**
 * The complete position a browser location shows: the address, plus the Resource
 * the location addresses within it.
 *
 * It **extends** the address rather than restating its three fields, and the
 * Resource arrives inside it rather than beside it. Do not pass the Resource
 * as a separate argument: a caller could then hand `destinationSync` an
 * address already carrying a Resource and a second one that disagreed with it,
 * and structural typing would have nothing to say. One value cannot disagree
 * with itself.
 *
 * The addressed Resource is `app`'s and not Navigation's (ADR 0081): it is read
 * from a URL and never written back, so it belongs to the position the browser
 * is showing without belonging to the address that decides push from replace.
 */
export interface AddressedPosition extends NavigationAddress {
  readonly addressedResourceId: ResourceId | null;
}

const sameAddress = (one: NavigationAddress, other: NavigationAddress): boolean =>
  one.selectedMapId === other.selectedMapId &&
  one.activeGraphId === other.activeGraphId &&
  one.presentingResourceId === other.presentingResourceId;

/**
 * Whether two positions are the same one.
 *
 * Exported because App holds the position it last decided about and must not
 * decide about it twice — which is what keeps mount, and StrictMode's second
 * invocation of the same effect, from writing history at all.
 */
export const samePosition = (one: AddressedPosition, other: AddressedPosition): boolean =>
  sameAddress(one, other) && one.addressedResourceId === other.addressedResourceId;

/**
 * The position an opening puts the application in, decided the way
 * `installDestinationOpening` decides it.
 *
 * A location that names no Graph does not leave the Active Graph unknown: it
 * opens whatever its Map opens on, which is Navigation's own
 * {@link openingGraphId} rather than a second answer written here.
 */
function openingPosition(space: Space, opening: DestinationOpening): AddressedPosition {
  return {
    selectedMapId: opening.selection,
    activeGraphId: opening.graphId ?? openingGraphId(resolveMap(space, opening.selection)),
    presentingResourceId: opening.presentationResourceId,
    addressedResourceId: opening.resourceId,
  };
}

/**
 * The destination that names a position, no more specifically than it has to.
 *
 * Three kinds are writable and a Resource destination is not one of them, in either
 * spelling. A Resource address is something the application *arrives at* — read off
 * a location and held in `addressedResourceId` until a choice clears it — and never
 * something it moves to, so writing one would answer a URL no operation asked
 * for: the canonical spelling silently narrowed into its contextual form, the
 * Active Graph dropped out of the address it names nothing of, and, for a Resource
 * the Map omits, a location this Space's own resolver refuses. The Resource
 * still decides {@link samePosition}, which is how a restored Resource location is
 * recognised as already open.
 *
 * Two rules decide whether the URL names the Active Graph. It must, when the
 * Map would open on some other Graph — a Map URL that reopens a
 * different Graph does not name this position at all. It also keeps naming one
 * the location already named in this same Map: leaving a presentation
 * returns to the Graph the presentation URL spelled out, and widening it to the
 * bare Map would throw away specificity the reader is holding. That
 * second rule is the surviving half of `adoptedMapDestination` — do not
 * widen a URL that already names something inside this Map.
 */
function positionDestination(
  space: Space,
  position: AddressedPosition,
  opening: DestinationOpening | null,
): ProductDestination {
  const spaceId = space.id;
  const { selectedMapId, activeGraphId, presentingResourceId } = position;
  if (presentingResourceId !== null && activeGraphId !== null) {
    return {
      kind: 'presentation',
      spaceId,
      mapId: selectedMapId,
      graphId: activeGraphId,
      resourceId: presentingResourceId,
    };
  }
  const namesGraph =
    opening !== null && opening.selection === selectedMapId && opening.graphId !== null;
  if (
    activeGraphId !== null &&
    (namesGraph || activeGraphId !== openingGraphId(resolveMap(space, selectedMapId)))
  ) {
    return {
      kind: 'map-graph',
      spaceId,
      mapId: selectedMapId,
      graphId: activeGraphId,
    };
  }
  return { kind: 'map', spaceId, mapId: selectedMapId };
}

/**
 * Decide what the browser should do about the position the application is at.
 *
 * The order is the rule, read top to bottom: a location that already opens this
 * exact position needs nothing; an address that has moved earns a history entry;
 * an address that has not, over a location that is narrower or stale, is
 * corrected in place. A location outside product addressing is left alone —
 * the application did not write it, it names no position to be wrong about, and
 * rewriting it on arrival would take an entry the reader never asked for.
 */
export function destinationSync({
  space,
  snapshot,
  pathname,
  position,
  synced,
}: DestinationSyncInput): DestinationSync {
  const restoration = destinationRestoration(space, snapshot, pathname);
  const opening = restoration.kind === 'opening' ? restoration.opening : null;
  if (opening !== null && samePosition(openingPosition(space, opening), position)) {
    return { kind: 'none' };
  }
  const destination = positionDestination(space, position, opening);
  if (!sameAddress(position, synced)) return { kind: 'push', destination };
  if (restoration.kind === 'ignored') return { kind: 'none' };
  return { kind: 'replace', destination };
}
