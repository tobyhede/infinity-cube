import type { MapPosition, ResourceId } from '@project/core';
import { dropTarget, edgeGestureAction, newResourceDrop } from './edge-authoring';
import type { EdgeDraft, ElementDropTarget, NewResourceDrop } from './edge-authoring';

type MouseRelease = Pick<MouseEvent, 'altKey' | 'clientX' | 'clientY'>;
type ReleaseEvent = MouseRelease | Pick<TouchEvent, 'type'>;

interface EdgeReleasePointer {
  readonly sourceId: string;
  readonly point: MapPosition;
  readonly modifierHeld: boolean;
}

export function edgeReleasePointer(
  sourceId: string | null,
  event: ReleaseEvent,
): EdgeReleasePointer | null {
  if (sourceId === null || !('altKey' in event) || !('clientX' in event)) return null;
  return {
    sourceId,
    point: { x: event.clientX, y: event.clientY },
    modifierHeld: event.altKey,
  };
}

export interface EdgeReleaseDrawing {
  readonly point: MapPosition;
  readonly connectionTarget: boolean;
  readonly element: ElementDropTarget;
}

/** Decides the release drop with `newResourceDrop`. */
export function edgeReleaseDrop(
  release: EdgeReleasePointer,
  drawing: EdgeReleaseDrawing,
  accepts: (from: string) => boolean,
): NewResourceDrop | null {
  return newResourceDrop(
    {
      kind: 'dragging',
      sourceId: release.sourceId,
      point: drawing.point,
      over: dropTarget(drawing),
      modifierHeld: release.modifierHeld,
    },
    accepts,
  );
}

/** Over anything else, keep the modifier value recorded by the key listeners. */
export function edgePointerModifier(over: ElementDropTarget, altKey: boolean): boolean | null {
  return over === 'empty-canvas' ? altKey : null;
}

export function edgeKeyModifier(connecting: boolean, key: string, type: string): boolean | null {
  return connecting && key === 'Alt' ? type === 'keydown' : null;
}

/**
 * Refuse a text selection that begins while a connection is drawn.
 *
 * A connection drag crosses text, and WebKitGTK starts a selection from it. A
 * later press on a handle inside that selection would begin a native drag of
 * the selection, and the pointer moves of the connection would not arrive.
 */
export function refuseSelectionWhileConnecting(
  connecting: boolean,
  selectStart: Pick<Event, 'preventDefault'>,
): void {
  if (connecting) selectStart.preventDefault();
}

/** Dispatch a drag event only while the gesture still owns it. */
export function runDuringEdgeDrag(connecting: boolean, handle: () => void): void {
  if (connecting) handle();
}

export function edgeDraftConnection(
  draft: EdgeDraft | null,
  to: ResourceId,
): ReturnType<typeof edgeGestureAction> {
  return draft?.kind === 'pointer-connect' ? edgeGestureAction(draft.from, to) : null;
}
