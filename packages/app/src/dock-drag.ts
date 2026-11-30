import type { MapPosition } from '@project/core';
import { exceedsDragThreshold, nearestSlot, type DockPosition } from './dock-placement';

export interface DragState {
  /**
   * The pointer that took hold, and the only one this gesture answers.
   *
   * A captured pointer does not make the others go away: `pointermove` and
   * `pointerup` arrive for every pointer over the element, and a handler that
   * reads whichever one fired last is a drag any second finger can take over
   * mid-press. Retained here rather than in a ref beside the gesture because it
   * *is* part of the gesture — there is no moment when one exists without the
   * other.
   */
  readonly pointerId: number;
  /** Surface position in container coordinates while the pointer holds it. */
  readonly x: number;
  readonly y: number;
  /** Where inside the dock the pointer took hold. */
  readonly offsetX: number;
  readonly offsetY: number;
  /** The slot a release would snap to, previewed while dragging. */
  readonly hint: DockPosition;
  /** Where the press began — what the threshold below is measured from. */
  readonly fromX: number;
  readonly fromY: number;
  /** Whether the press has travelled far enough to be a drag rather than a click. */
  readonly moved: boolean;
}

interface DockDragBounds {
  readonly docked: Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;
  readonly container: Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom'>;
}

export function beginDockDrag(
  pointerId: number,
  point: MapPosition,
  { container, docked }: DockDragBounds,
  hint: DockPosition,
): DragState {
  return {
    pointerId,
    x: docked.left - container.left,
    y: docked.top - container.top,
    offsetX: point.x - docked.left,
    offsetY: point.y - docked.top,
    hint,
    fromX: point.x,
    fromY: point.y,
    moved: false,
  };
}

export function moveDockDrag(
  held: DragState,
  point: MapPosition,
  { container, docked }: DockDragBounds,
): DragState {
  if (!held.moved && !exceedsDragThreshold({ x: held.fromX, y: held.fromY }, point)) return held;
  const left = point.x - held.offsetX;
  const top = point.y - held.offsetY;
  return {
    ...held,
    moved: true,
    x: left - container.left,
    y: top - container.top,
    hint: nearestSlot(container, {
      left,
      top,
      right: left + docked.width,
      bottom: top + docked.height,
    }),
  };
}
