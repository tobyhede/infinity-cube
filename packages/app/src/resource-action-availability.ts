import type { MapId } from '@project/core';
import type { EntityAction } from '@project/ui';
import type { PluginGate } from './plugin-host/plugin-gate';
import { describeAuthoringRefusal } from './authoring-refusal';

/**
 * Whether a Resource command an open source edit protects may run (ADR 0199):
 * the reason it is unavailable, and the menu item drawn with it.
 */

export const protectionReason = (title: string | undefined): string | undefined =>
  title === undefined ? undefined : describeAuthoringRefusal({ code: 'open-source-edit', title });

/** `action` drawn unavailable for `reason`, or as it is where there is none. */
export function unavailableFor(action: EntityAction, reason: string | undefined): EntityAction {
  if (reason === undefined) return action;
  return { ...action, disabled: true, description: reason, shortcut: undefined };
}

/** Why Remove from Map of `ids` from this Map is unavailable while a source edit is open. */
export function removalReason(
  gate: Pick<PluginGate, 'protectedBy'>,
  edits: ReturnType<PluginGate['sourceEdits']>,
  ids: readonly string[],
  mapId: MapId,
): string | undefined {
  if (edits.size === 0) return undefined;
  return protectionReason(gate.protectedBy(ids, mapId));
}
