import type { DockIdentity } from './components/command-dock-shared';

interface RenamingSubject {
  readonly name: DockIdentity;
  readonly subject: string;
}

interface RenameIdentity {
  readonly subject: string;
  readonly renameable: boolean;
}

export type RenameIdentities = Readonly<Record<DockIdentity, RenameIdentity>>;

export interface DockRenameState {
  readonly replacementEpoch: number;
  readonly renaming: RenamingSubject | null;
}

export function dockRenameState(
  last: DockRenameState,
  replacementEpoch: number,
  identities: RenameIdentities,
): DockRenameState {
  const { renaming } = last;
  const sameSubject = renaming === null || identities[renaming.name].subject === renaming.subject;
  if (last.replacementEpoch === replacementEpoch && sameSubject) return last;
  return { replacementEpoch, renaming: null };
}

export function requestedDockRename(
  last: DockRenameState,
  identity: DockIdentity | null,
  identities: RenameIdentities,
): DockRenameState {
  const renaming =
    identity === null ? null : { name: identity, subject: identities[identity].subject };
  if (last.renaming?.name === renaming?.name && last.renaming?.subject === renaming?.subject)
    return last;
  return { ...last, renaming };
}

export function dockRenameIsLive(state: DockRenameState, identities: RenameIdentities): boolean {
  return state.renaming !== null && identities[state.renaming.name].renameable;
}
