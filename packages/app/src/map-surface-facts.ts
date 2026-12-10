import type { AuthoringInProgress } from './authoring-availability';
import type { CanvasRendering } from './canvas-rendering';
import type { AuthoringFacts } from './use-authoring-availability';

/**
 * The availability facts a drawing answers from its render-adapter half: it
 * may be edited while the adapter holds Resources on the canvas.
 */
export function renderedFacts(
  rendering: Pick<CanvasRendering, 'hasResourcesOnCanvas' | 'editingEmbeddedMap'>,
): Pick<AuthoringInProgress, 'editable' | 'editingEmbeddedMap'> {
  return {
    editable: rendering.hasResourcesOnCanvas,
    editingEmbeddedMap: rendering.editingEmbeddedMap,
  };
}

export function mapSurfaceFacts(
  facts: Pick<AuthoringFacts, 'presenting' | 'spaceOnCanvas'>,
  rendering: Pick<CanvasRendering, 'hasResourcesOnCanvas' | 'editingEmbeddedMap'>,
  ownReplacement: boolean,
  anyReplacement: boolean,
  editingSource: boolean,
): AuthoringFacts {
  return {
    ...facts,
    ...renderedFacts(rendering),
    replacingImage: ownReplacement || anyReplacement,
    editingSource,
  };
}
