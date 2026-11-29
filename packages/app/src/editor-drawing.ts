import {
  COLLAPSED_RESOURCE_SIZE,
  resourceSize,
  type ResourceId,
  type ResourcePlacement,
  type ResourceSize,
} from '@project/core';
import { Placement } from '@project/graph';
import type { EditorSizing } from '@project/resource-api/view';

export const sameSize = (a: ResourceSize | undefined, b: ResourceSize | undefined): boolean =>
  a?.width === b?.width && a?.height === b?.height;

/** The size an editor asks for before any cap: its Edit size, else its suggestion, else its own size. */
const uncappedEditorSize = (at: ResourcePlacement, editor: EditorSizing): ResourceSize =>
  at.editSize ?? editor.suggestedSize ?? resourceSize(at);

export function cappedSize(size: ResourceSize, cap?: ResourceSize): ResourceSize {
  return cap === undefined
    ? size
    : { width: Math.min(size.width, cap.width), height: Math.min(size.height, cap.height) };
}

export interface EditorResizeStart {
  readonly initial: ResourceSize;
  readonly uncapped: ResourceSize;
}

export function editorResizeStart(
  original: ResourcePlacement | undefined,
  drawn: ResourcePlacement,
  sizing: EditorSizing | undefined,
): EditorResizeStart | undefined {
  if (original === undefined || sizing === undefined) return undefined;
  return { initial: resourceSize(drawn), uncapped: uncappedEditorSize(original, sizing) };
}

/** Preserve the uncapped size on each axis the gesture leaves visibly unchanged. */
export function resizedEditorSize(
  editor: EditorResizeStart,
  drawn: ResourceSize,
): ResourceSize | undefined {
  if (sameSize(drawn, editor.initial)) return undefined;
  return {
    width: Math.max(
      COLLAPSED_RESOURCE_SIZE.width,
      drawn.width === editor.initial.width ? editor.uncapped.width : drawn.width,
    ),
    height: Math.max(
      COLLAPSED_RESOURCE_SIZE.height,
      drawn.height === editor.initial.height ? editor.uncapped.height : drawn.height,
    ),
  };
}

/**
 * Draw each editor at its stored Edit size or its plugin's suggested size,
 * within the visible canvas. The Map keeps its authored placement.
 */
export function editorPlacement(
  placement: Placement,
  editors: ReadonlyMap<ResourceId, EditorSizing>,
  cap?: ResourceSize,
  neighbours?: ReadonlySet<ResourceId>,
): Placement {
  let drawn = placement;
  for (const [resourceId, editor] of editors) {
    const at = drawn.get(resourceId);
    if (at === undefined) continue;
    const size = resourceSize(at);
    const capped = cappedSize(uncappedEditorSize(at, editor), cap);
    if (sameSize(capped, size)) continue;
    const displaced = Placement.displace(drawn, resourceId, size, capped, neighbours);
    drawn = Placement.place(displaced, resourceId, { ...at, size: capped });
  }
  return drawn;
}
