import type { MapId } from '@project/core';
import type { EntityAction } from '@project/ui';
import type { PluginGate } from './plugin-host/plugin-gate';
import { describeAuthoringRefusal } from './authoring-refusal';

/**
 * Whether a Resource command an open source edit protects may run (ADR 0199):
 * the reason it is unavailable, and the menu item drawn with it.
 */

/** Why a command over `ids`, on `mapId` or on any Map, waits for an open source edit's tab to close. */
export function protectionReason(
  gate: Pick<PluginGate, 'protectedBy'>,
  ids: readonly string[],
  mapId?: MapId,
): string | undefined {
  const title = gate.protectedBy(ids, mapId);
  return title === undefined
    ? undefined
    : describeAuthoringRefusal({ code: 'open-source-edit', title });
}

/** Collect the removal targets for protection only while a source edit is open. */
export function removalReason(
  gate: Pick<PluginGate, 'protectedBy'>,
  edits: ReadonlyMap<unknown, unknown>,
  targets: () => readonly string[],
  mapId: MapId,
): string | undefined {
  if (edits.size === 0) return undefined;
  return protectionReason(gate, targets(), mapId);
}

/** `action` drawn unavailable for `reason`, or as it is where there is none. */
export function unavailableFor(action: EntityAction, reason: string | undefined): EntityAction {
  if (reason === undefined) return action;
  return { ...action, disabled: true, description: reason, shortcut: undefined };
}
