import type { ResourceId } from '@project/core';
import { canvasElement } from './canvas-element';
import type { ComposedApp } from './compose-app';
import type { FocusFallback } from './delete-confirmation';

/**
 * Where a question a Resource's rail armed returns the caret once the menu row
 * that armed it has closed with its menu.
 */

/**
 * The Actions trigger on a Resource's rail, while the rail is drawn: on the
 * canvas's own Map, where the rail is named by the Resource, or else in a drawn
 * Map, where it is named by the node `embeddedNodeId` makes for it. Only the
 * selected Resource's rail is drawn, and one drawing holds the selection.
 */
const actionsTriggerOf = (resourceId: ResourceId): HTMLElement | null => {
  const trigger = '[data-slot="entity-actions-trigger"]';
  const id = CSS.escape(resourceId);
  return (
    document.querySelector<HTMLElement>(`[data-resource-rail-for="${id}"] ${trigger}`) ??
    document.querySelector<HTMLElement>(
      `[data-resource-rail-for^="embedded:"][data-resource-rail-for$=":${id}"] ${trigger}`,
    )
  );
};

/**
 * Where Delete from Space's question returns the caret when the menu row that
 * armed it has closed with its menu: the Resource's Actions trigger while the
 * Space still holds the Resource, and otherwise the canvas, where a completed
 * Edit with no subject left leaves it. Read when the question closes, from the
 * working Space rather than the drawn one, because the rail is still drawn for
 * a moment after the deletion completes.
 */
export const railFocusFallback =
  (currentSpace: ComposedApp['currentSpace'], resourceId: ResourceId): FocusFallback =>
  () =>
    (currentSpace().lookup.resource(resourceId) === undefined
      ? null
      : actionsTriggerOf(resourceId)) ?? canvasElement();

/**
 * Where Remove from Map's question returns the caret when the menu row that
 * armed it has closed: the Resource's Actions trigger while the Map still
 * places the Resource, and otherwise the canvas. Read from the working Space
 * when the question closes, as {@link railFocusFallback} is, because the rail
 * is still drawn for a moment after the removal completes.
 */
export const railRemovalFocusFallback =
  (surface: ComposedApp['surface'], resourceId: ResourceId): FocusFallback =>
  () =>
    (Object.hasOwn(surface.view().selectedMap.map.positions, resourceId)
      ? actionsTriggerOf(resourceId)
      : null) ?? canvasElement();
