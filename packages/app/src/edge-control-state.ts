import type { EdgeDraft } from './edge-authoring';
import type { EdgeSubject } from './render-adapter';

/** A draft left over after authoring is withdrawn shows nothing. */
export function activeEdgeDraft(enabled: boolean, draft: EdgeDraft | null): EdgeDraft | null {
  return enabled ? draft : null;
}

interface EdgeControlState {
  readonly editingTitle: EdgeSubject | null;
  readonly hovered: string | null;
}

/** `activeDraft` is already gated by `activeEdgeDraft`; the hover is gated here. */
export function edgeControlState(
  enabled: boolean,
  activeDraft: EdgeDraft | null,
  hovered: string | null,
): EdgeControlState {
  return {
    editingTitle:
      activeDraft?.kind === 'title'
        ? { graphId: activeDraft.graphId, edge: activeDraft.edge }
        : null,
    hovered: enabled ? hovered : null,
  };
}
