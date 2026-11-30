import { describe, expect, it } from 'vitest';
import {
  dockRenameIsLive,
  dockRenameState,
  requestedDockRename,
  type DockRenameState,
} from '../src/dock-renaming';

const identities = {
  Space: { subject: 'space', renameable: true },
  Map: { subject: 'map', renameable: true },
  Graph: { subject: 'graph', renameable: true },
};
const idle: DockRenameState = { replacementEpoch: 0, renaming: null };

describe('Dock renaming', () => {
  it('keeps the same rename until its subject or replacement epoch changes', () => {
    const editing = requestedDockRename(idle, 'Map', identities);
    expect(dockRenameState(editing, 0, identities)).toBe(editing);
    expect(dockRenameState(editing, 1, identities)).toEqual({ ...idle, replacementEpoch: 1 });
    expect(
      dockRenameState(editing, 0, { ...identities, Map: { subject: 'other', renameable: true } }),
    ).toEqual(idle);
  });

  it('reports only a rename with an available command as live', () => {
    const editing = requestedDockRename(idle, 'Graph', identities);
    const unavailable = { ...identities, Graph: { ...identities.Graph, renameable: false } };
    expect(dockRenameIsLive(editing, identities)).toBe(true);
    expect(dockRenameIsLive(editing, unavailable)).toBe(false);
    expect(requestedDockRename(editing, 'Graph', identities)).toBe(editing);
    expect(requestedDockRename(editing, null, identities)).toEqual(idle);
  });
});
