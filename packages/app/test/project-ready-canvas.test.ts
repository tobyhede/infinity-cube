import { describe, expect, it, vi } from 'vitest';
import { projectReadyCanvas } from '../src/canvas-content';

describe('project ready canvas', () => {
  const interaction = { activeGraphId: null, selectedResourceId: null };
  const graph = { resources: [], edges: [] };

  it('does not project a pending or failed layout', () => {
    const project = vi.fn();
    expect(projectReadyCanvas({ kind: 'pending' }, { project }, interaction)).toBeNull();
    expect(
      projectReadyCanvas({ kind: 'failed', error: new Error('layout') }, { project }, interaction),
    ).toBeNull();
    expect(project).not.toHaveBeenCalled();
  });

  it('projects the settled graph with the current interaction', () => {
    const projected = { nodes: [], edges: [] };
    const project = vi.fn(() => projected);
    expect(
      projectReadyCanvas({ kind: 'ready', strategyGraph: graph }, { project }, interaction),
    ).toBe(projected);
    expect(project).toHaveBeenCalledWith(graph, interaction);
  });
});
