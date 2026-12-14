import type { ResourceId } from '@project/core';
import { canvasElement } from './canvas-element';
import type { ComposedApp } from './compose-app';
import type { FocusFallback } from './delete-confirmation';
import { placedOnShownMap } from './removal-caret';

/**
 * Where a question a Resource's rail armed returns the caret once the menu row
 * that armed it has closed with its menu.
 */

/**
 * The Actions trigger on the rail of the node `nodeId` names, while the rail is
 * drawn. The drawing that armed the question names its own node: the Resource's
 * id on the canvas's own Map, and the id `embeddedNodeId` makes in a drawn Map.
 */
const actionsTriggerOf = (nodeId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(
    `[data-resource-rail-for="${CSS.escape(nodeId)}"] [data-slot="entity-actions-trigger"]`,
  );

/**
 * Where Delete from Space's question returns the caret when the menu row that
 * armed it has closed with its menu: the Actions trigger of the node `nodeId`
 * names while the Space still holds the Resource, and otherwise the canvas,
 * where a completed Edit with no subject left leaves it. Read when the question
 * closes, from the working Space rather than the drawn one, because the rail is
 * still drawn for a moment after the deletion completes
 * (`resource-rail-actions.test.tsx`, `returns the caret to the Actions trigger
 * on Cancel and to the canvas on Delete`).
 */
export const railFocusFallback =
  (
    currentSpace: ComposedApp['currentSpace'],
    resourceId: ResourceId,
    nodeId: string,
  ): FocusFallback =>
  () =>
    (currentSpace().lookup.resource(resourceId) === undefined ? null : actionsTriggerOf(nodeId)) ??
    canvasElement();

/**
 * Where Remove from Map's question returns the caret when the menu row that
 * armed it has closed: the Actions trigger of the node `nodeId` names while the
 * Map still places the Resource, and otherwise the canvas. Read from the
 * working Space when the question closes, as {@link railFocusFallback} is.
 */
export const railRemovalFocusFallback =
  (surface: ComposedApp['surface'], resourceId: ResourceId, nodeId: string): FocusFallback =>
  () =>
    (placedOnShownMap(surface, resourceId) ? actionsTriggerOf(nodeId) : null) ?? canvasElement();
