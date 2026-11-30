export interface CanvasTitleState {
  readonly editingResource: string | null;
  readonly authoringEnabled: boolean;
  readonly lastCreated: string | null;
}

export function setCanvasTitleResource(
  last: CanvasTitleState,
  editingResource: string | null,
): CanvasTitleState {
  return last.editingResource === editingResource ? last : { ...last, editingResource };
}

export function canvasTitleState(
  last: CanvasTitleState,
  authoringEnabled: boolean,
  lastCreated: string | null,
  bodyEditing: boolean,
): CanvasTitleState {
  if (last.authoringEnabled === authoringEnabled && last.lastCreated === lastCreated) return last;
  let editingResource = last.editingResource;
  if (last.authoringEnabled && !authoringEnabled) editingResource = null;
  if (last.lastCreated !== lastCreated && lastCreated !== null && !bodyEditing) {
    editingResource = lastCreated;
  }
  return { authoringEnabled, lastCreated, editingResource };
}
