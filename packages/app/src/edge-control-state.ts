import type { EdgeDraft } from './edge-authoring';
import type { EdgeSubject } from './render-adapter';

interface EdgeControlState {
  readonly editingTitle: EdgeSubject | null;
  readonly hovered: string | null;
}

export function edgeControlState(
  enabled: boolean,
  draft: EdgeDraft | null,
  hovered: string | null,
): EdgeControlState {
  const visibleDraft = enabled ? draft : null;
  return {
    editingTitle:
      visibleDraft?.kind === 'title'
        ? { graphId: visibleDraft.graphId, edge: visibleDraft.edge }
        : null,
    hovered: enabled ? hovered : null,
  };
}
