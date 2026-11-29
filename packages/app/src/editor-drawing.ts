import {
  COLLAPSED_RESOURCE_SIZE,
  resourceSize,
  type ResourceId,
  type ResourcePlacement,
  type ResourceSize,
} from '@project/core';
import { Placement } from '@project/graph';
import type { EditorSizing } from '@project/resource-api/view';

const sameSize = (a: ResourceSize | undefined, b: ResourceSize | undefined): boolean =>
  a?.width === b?.width && a?.height === b?.height;

/** The size an editor asks for before the visible canvas caps it: its Edit size, else its suggestion, else its own size. */
const uncappedEditorSize = (at: ResourcePlacement, editor: EditorSizing): ResourceSize =>
  at.editSize ?? editor.suggestedSize ?? resourceSize(at);

function cappedSize(size: ResourceSize, visibleCanvas?: ResourceSize): ResourceSize {
  return visibleCanvas === undefined
    ? size
    : {
        width: Math.min(size.width, visibleCanvas.width),
        height: Math.min(size.height, visibleCanvas.height),
      };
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

/** A viewport smaller than Closed Size cannot offer a new length on that axis. */
export function previewEditorSize(
  start: EditorResizeStart,
  requested: ResourceSize,
  visibleCanvas: ResourceSize | undefined,
): ResourceSize {
  if (visibleCanvas === undefined) return requested;
  return {
    width:
      visibleCanvas.width < COLLAPSED_RESOURCE_SIZE.width
        ? start.initial.width
        : Math.min(requested.width, visibleCanvas.width),
    height:
      visibleCanvas.height < COLLAPSED_RESOURCE_SIZE.height
        ? start.initial.height
        : Math.min(requested.height, visibleCanvas.height),
  };
}

/**
 * Whether a drawn length is where the gesture started on its axis, compared in
 * whole pixels: either the drawn start, or that start raised to the Closed Size
 * floor the Resize control applies to every request.
 */
function leftAlone(drawn: number, initial: number, floor: number): boolean {
  const rounded = Math.round(drawn);
  return rounded === Math.round(initial) || rounded === Math.round(Math.max(initial, floor));
}

/**
 * Preserve the uncapped size on each axis the gesture leaves where it started,
 * and make no Edit when both are. The Edit floors the result at the Closed Size
 * (`app/test/space-authoring-operations.test.ts` › "floors an Edit size of
 * $editSize at the Closed Size on each axis").
 */
export function resizedEditorSize(
  editor: EditorResizeStart,
  drawn: ResourceSize,
): ResourceSize | undefined {
  const { initial, uncapped } = editor;
  const width = leftAlone(drawn.width, initial.width, COLLAPSED_RESOURCE_SIZE.width);
  const height = leftAlone(drawn.height, initial.height, COLLAPSED_RESOURCE_SIZE.height);
  if (width && height) return undefined;
  return {
    width: width ? uncapped.width : drawn.width,
    height: height ? uncapped.height : drawn.height,
  };
}

/**
 * Draw each editor at its stored Edit size or its plugin's suggested size,
 * within the visible canvas. The Map keeps its authored placement.
 */
function editorPlacement(
  placement: Placement,
  editors: ReadonlyMap<ResourceId, EditorSizing>,
  visibleCanvas: ResourceSize | undefined,
  neighbours: ReadonlySet<ResourceId>,
): Placement {
  let drawn = placement;
  for (const [resourceId, editor] of editors) {
    const at = drawn.get(resourceId);
    if (at === undefined) continue;
    const size = resourceSize(at);
    const capped = cappedSize(uncappedEditorSize(at, editor), visibleCanvas);
    if (sameSize(capped, size)) continue;
    const displaced = Placement.displace(drawn, resourceId, size, capped, neighbours);
    drawn = Placement.place(displaced, resourceId, { ...at, size: capped });
  }
  return drawn;
}

const sameEditors = (
  a: ReadonlyMap<ResourceId, EditorSizing>,
  b: ReadonlyMap<ResourceId, EditorSizing>,
): boolean =>
  a.size === b.size &&
  [...a].every(([resourceId, editor]) => {
    const other = b.get(resourceId);
    return other !== undefined && sameSize(other.suggestedSize, editor.suggestedSize);
  });

/** The editor's temporary drawing rules, separate from authored Map placement. */
export class EditorDrawing {
  static readonly empty = new EditorDrawing(new Map(), undefined, new Set(), Symbol());

  readonly editors: ReadonlyMap<ResourceId, EditorSizing>;
  readonly visibleCanvas: ResourceSize | undefined;
  readonly #neighbours: ReadonlySet<ResourceId>;
  readonly #session: symbol;

  private constructor(
    editors: ReadonlyMap<ResourceId, EditorSizing>,
    visibleCanvas: ResourceSize | undefined,
    neighbours: ReadonlySet<ResourceId>,
    session: symbol,
  ) {
    this.editors = editors;
    this.visibleCanvas = visibleCanvas;
    this.#neighbours = neighbours;
    this.#session = session;
  }

  configure(
    editors: ReadonlyMap<ResourceId, EditorSizing>,
    visibleCanvas: ResourceSize | undefined,
    authored: () => Placement,
  ): EditorDrawing {
    const nextEditors = sameEditors(this.editors, editors) ? this.editors : editors;
    const nextVisibleCanvas = sameSize(this.visibleCanvas, visibleCanvas)
      ? this.visibleCanvas
      : visibleCanvas;
    if (nextEditors === this.editors && nextVisibleCanvas === this.visibleCanvas) return this;
    const sameSession =
      editors.size === this.editors.size && [...editors.keys()].every((id) => this.editors.has(id));
    // Only Resources already present when editing starts can be moved aside.
    const neighbours = sameSession
      ? this.#neighbours
      : new Set(editors.size ? authored().keys() : []);
    return new EditorDrawing(
      nextEditors,
      nextVisibleCanvas,
      neighbours,
      sameSession ? this.#session : Symbol(),
    );
  }

  /** No editors, keeping the visible canvas; the next editors start a new session. */
  ended(): EditorDrawing {
    return this.configure(new Map(), this.visibleCanvas, Placement.empty);
  }

  draw(authored: Placement): Placement {
    return editorPlacement(authored, this.editors, this.visibleCanvas, this.#neighbours);
  }

  acceptMoves(atSubmission: EditorDrawing, moved: Iterable<ResourceId>): EditorDrawing {
    if (atSubmission.#session !== this.#session) return this;
    const neighbours = new Set(this.#neighbours);
    for (const id of moved) neighbours.delete(id);
    if (neighbours.size === this.#neighbours.size) return this;
    return new EditorDrawing(this.editors, this.visibleCanvas, neighbours, this.#session);
  }
}
