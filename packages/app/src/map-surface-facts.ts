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

/** What the application's Claim chain says of a drawing's composition, and of every one. */
export interface GateFacts {
  /** Exclusive work runs behind this drawing's composition's gate. */
  readonly ownReplacement: boolean;
  /** Some composed Space replaces an image. */
  readonly anyReplacement: boolean;
  /** A source edit's Claim is held behind this drawing's composition's gate. */
  readonly editingSource: boolean;
}

export function mapSurfaceFacts(
  facts: Pick<AuthoringFacts, 'presenting' | 'spaceOnCanvas'>,
  rendering: Pick<CanvasRendering, 'hasResourcesOnCanvas' | 'editingEmbeddedMap'>,
  { ownReplacement, anyReplacement, editingSource }: GateFacts,
): AuthoringFacts {
  return {
    ...facts,
    ...renderedFacts(rendering),
    replacingImage: ownReplacement || anyReplacement,
    editingSource,
  };
}
