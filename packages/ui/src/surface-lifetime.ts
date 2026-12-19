import type { ResumeEditCommands } from '@project/resource-api/view/host';
import type { Claim } from '@project/resource-api/view';
import type { ClaimHolder, PluginHostClaim, PluginOperations } from './plugin-catalog';
import type { DrawnClaim } from './source-editor-pane';

/** A Reference's Target inherits this offer from the Reference drawing (ED-84). */
export function resumeCommandsForSurface(
  commands: ResumeEditCommands | undefined,
  operations: PluginOperations,
  readOnly: boolean,
): ResumeEditCommands | undefined {
  return readOnly || operations.withdrawn || operations.selectEdit === undefined
    ? undefined
    : commands;
}

/**
 * One mounted surface's lifetime: the key its drawing is known by, whether it
 * is still drawn, and a Claim it was granted, whose `unmount` tells the host
 * this surface is gone, releasing every Claim taken through it. One is kept,
 * the latest, since each says the same of the same surface; keeping every one
 * would grow with each Claim taken and tell the host once per Claim. A surface
 * on the Map and one inside an embedding each mint one.
 */
export interface SurfaceLifetime {
  readonly drawing: symbol;
  readonly drawn: () => boolean;
  readonly hold: (claim: PluginHostClaim) => void;
  readonly begin: () => void;
  readonly end: () => void;
}

export function createSurfaceLifetime(): SurfaceLifetime {
  let drawn = true;
  let held: PluginHostClaim | null = null;
  return {
    drawing: Symbol('drawing'),
    drawn: () => drawn,
    hold: (claim) => {
      held = claim;
    },
    begin: () => {
      drawn = true;
    },
    end: () => {
      drawn = false;
      const last = held;
      held = null;
      last?.unmount();
    },
  };
}

/**
 * Select the parked source edit of the drawing keyed `drawing`, where the
 * surface offers a way back to the Claim (ADR 0193).
 */
export const selectingIn =
  (selectEdit: ((drawing: symbol) => boolean) | undefined, drawing: symbol) => (): void => {
    selectEdit?.(drawing);
  };

/**
 * The Claim to edit source a surface hands its plugin, from the host's: each
 * one granted is told to `onClaim`, so unmounting releases it (ADR 0193).
 */
export const editClaimOf = (
  hostEditClaim: ((drawing: symbol) => PluginHostClaim | undefined) | undefined,
  drawing: symbol,
  onClaim: (claim: PluginHostClaim) => void,
): (() => Claim | undefined) | undefined =>
  hostEditClaim === undefined
    ? undefined
    : () => {
        const held = hostEditClaim(drawing);
        if (held === undefined) return undefined;
        onClaim(held);
        return { release: () => held.release() };
      };

/** Whether a surface's drawing holds the Claim, as the Editor Pane reads it (ADR 0193). */
export const drawnClaim = (
  claimHolder: ((drawing: symbol) => ClaimHolder) | undefined,
  holder: ClaimHolder,
): DrawnClaim => {
  if (claimHolder === undefined) return 'unsaid';
  return holder === 'this-drawing' ? 'selected' : 'parked';
};

/**
 * The host's way back to a parked source edit, granted only while the
 * surface is drawn: a tab kept past its surface selects nothing (ADR 0193).
 */
export const selectWhileDrawn = (
  lifetime: SurfaceLifetime,
  selectEdit: ((drawing: symbol) => boolean) | undefined,
): ((drawing: symbol) => boolean) | undefined =>
  selectEdit === undefined ? undefined : (drawing) => lifetime.drawn() && selectEdit(drawing);
