import { describe, expect, it } from 'vitest';
import { uuidSchema, type ResourceId } from '@project/core';
import { Placement } from '@project/graph';
import {
  EMBEDDED_AT_AUTHORED,
  editorToShow,
  embeddedEditorInView,
  embeddedWindowSize,
  panToShowEditor,
  visibleCanvas,
  type EditorToShow,
} from '../src/editor-in-view';

const RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const OTHER = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const AREA = { width: 1000, height: 800 };
const VISIBLE = { width: 904, height: 704 };
const AT_ORIGIN = { x: 0, y: 0, zoom: 1 };

const editor = (rect: EditorToShow['rect'], resourceId: ResourceId = RESOURCE): EditorToShow => ({
  resourceId,
  rect,
});

/** The pan to show `rect` when an edit begins. */
const panOnBegin = (
  rect: EditorToShow['rect'],
  viewport: { x: number; y: number; zoom: number },
  area: { width: number; height: number },
) => panToShowEditor(undefined, editor(rect), VISIBLE, viewport, area).pan ?? { x: 0, y: 0 };

describe('the visible canvas (ADR 0178)', () => {
  it('is the visible canvas less a margin, at the zoom', () => {
    expect(visibleCanvas(AREA, 1)).toEqual({ width: 904, height: 704 });
    expect(visibleCanvas(AREA, 0.5)).toEqual({ width: 1808, height: 1408 });
  });

  it('shrinks each margin before using space needed for the Closed Size', () => {
    const narrow = { width: 300, height: 400 };
    expect(visibleCanvas(narrow, 1)).toEqual({ width: 260, height: 304 });
    expect(panOnBegin({ x: 0, y: 0, width: 260, height: 304 }, AT_ORIGIN, narrow)).toEqual({
      x: 20,
      y: 48,
    });

    const short = { width: 1000, height: 180 };
    expect(visibleCanvas(short, 1)).toEqual({ width: 904, height: 146 });
    expect(panOnBegin({ x: 100, y: 25, width: 300, height: 146 }, AT_ORIGIN, short)).toEqual({
      x: 0,
      y: -8,
    });
  });

  it('uses the whole visible axis when the zoomed Closed Size cannot fit', () => {
    const small = { width: 100, height: 90 };
    expect(visibleCanvas(small, 4)).toEqual({ width: 25, height: 22.5 });
    expect(
      panOnBegin({ x: 10, y: 5, width: 25, height: 22.5 }, { x: 0, y: 0, zoom: 4 }, small),
    ).toEqual({ x: -40, y: -20 });
  });

  it('is absent for a canvas or a window not yet measured', () => {
    expect(visibleCanvas({ width: 0, height: 800 }, 1)).toBeUndefined();
    expect(visibleCanvas({ width: 1000, height: 0 }, 1)).toBeUndefined();
    expect(visibleCanvas(AREA, 1, { width: 0, height: 400 })).toBeUndefined();
  });

  it('is the smaller of the canvas and an embedded window on each axis', () => {
    expect(visibleCanvas(AREA, 1, { width: 500, height: 1200 })).toEqual({
      width: 404,
      height: 704,
    });
    expect(embeddedWindowSize({ left: 20, right: 520, top: 30, bottom: 430 }, 2)).toEqual({
      width: 1000,
      height: 800,
    });
  });
});

describe('the least pan that shows an editor (ADR 0178)', () => {
  it('pans nothing for an editor already in view', () => {
    const decided = panToShowEditor(
      undefined,
      editor({ x: 100, y: 100, width: 300, height: 200 }),
      VISIBLE,
      AT_ORIGIN,
      AREA,
    );
    expect(decided).toEqual({ shown: { resourceId: RESOURCE, visibleCanvas: VISIBLE } });
  });

  it('pans the least distance that shows an editor reaching past the right and bottom', () => {
    expect(panOnBegin({ x: 600, y: 500, width: 500, height: 400 }, AT_ORIGIN, AREA)).toEqual({
      x: -148,
      y: -148,
    });
  });

  it('pans to show an editor reaching past the left and top, at the zoom', () => {
    expect(
      panOnBegin({ x: -100, y: -50, width: 200, height: 100 }, { x: 0, y: 0, zoom: 2 }, AREA),
    ).toEqual({ x: 248, y: 148 });
  });

  it('keeps the top-left in view for an editor larger than the visible canvas', () => {
    expect(
      panOnBegin({ x: 0, y: 0, width: 2000, height: 2000 }, { x: -10, y: -10, zoom: 1 }, AREA),
    ).toEqual({ x: 58, y: 58 });
  });
});

describe('when the camera pans to an editor (ADR 0182)', () => {
  const PAST = editor({ x: 600, y: 500, width: 500, height: 400 });
  const shownAt = (visible: typeof VISIBLE, resourceId: ResourceId = RESOURCE) => ({
    resourceId,
    visibleCanvas: visible,
  });

  it('does not pan when a resize or a drag changes the editor’s rect', () => {
    const shown = shownAt(VISIBLE);
    for (const rect of [
      { x: 100, y: 100, width: 1200, height: 900 },
      { x: -400, y: 100, width: 1200, height: 900 },
    ])
      expect(panToShowEditor(shown, editor(rect), VISIBLE, AT_ORIGIN, AREA)).toEqual({ shown });
  });

  it('pans when the visible canvas changes', () => {
    const changed = { width: 800, height: 600 };
    expect(panToShowEditor(shownAt(VISIBLE), PAST, changed, AT_ORIGIN, AREA)).toEqual({
      shown: shownAt(changed),
      pan: { x: -148, y: -148 },
    });
  });

  it('pans again when another edit begins', () => {
    const other = editor(PAST.rect, OTHER);
    expect(panToShowEditor(shownAt(VISIBLE), other, VISIBLE, AT_ORIGIN, AREA)).toEqual({
      shown: shownAt(VISIBLE, OTHER),
      pan: { x: -148, y: -148 },
    });
  });

  it('shows nothing when the edit ends or the canvas is not yet measured', () => {
    expect(panToShowEditor(shownAt(VISIBLE), undefined, VISIBLE, AT_ORIGIN, AREA)).toEqual({
      shown: undefined,
    });
    expect(panToShowEditor(undefined, PAST, undefined, AT_ORIGIN, AREA)).toEqual({
      shown: undefined,
    });
  });

  it('shows the first editor the placement places, at its drawn rect', () => {
    const drawn = Placement.fromEntries([
      [OTHER, { x: 10, y: 20, size: { width: 640, height: 360 } }],
    ]);
    const editors = new Map<ResourceId, unknown>([
      [RESOURCE, {}],
      [OTHER, {}],
    ]);
    expect(editorToShow(drawn, editors)).toEqual(
      editor({ x: 10, y: 20, width: 640, height: 360 }, OTHER),
    );
    expect(editorToShow(drawn, new Map())).toBeUndefined();
  });
});

describe('keeping an editor in view inside a Space Resource', () => {
  const bounds = { left: 20, right: 520, top: 30, bottom: 430 };
  const authored = { zoom: 2, offset: { x: 10, y: 20 } };
  const window = { bounds, absolute: { x: 0, y: 0 }, authored };
  const visible = visibleCanvas(AREA, 1, embeddedWindowSize(bounds, 1));
  const drawnEditor = editor({ x: 200, y: 190, width: 404, height: 304 });

  it('is drawn within the smaller of the window and the canvas', () => {
    expect(visible).toEqual({ width: 404, height: 304 });
  });

  it('shifts its framing within the clipped window, and the canvas keeps the panned editor in view', () => {
    const inView = embeddedEditorInView(EMBEDDED_AT_AUTHORED, drawnEditor, visible, window, 1);
    expect(inView.framing).toEqual({ zoom: 2, offset: { x: -332, y: -302 } });
    expect(inView.editorOnCanvas).toEqual(editor({ x: 68, y: 78, width: 404, height: 304 }));
  });

  it('keeps its view while the edit and the visible canvas stay the same', () => {
    const { view } = embeddedEditorInView(EMBEDDED_AT_AUTHORED, drawnEditor, visible, window, 1);
    const resized = editor({ ...drawnEditor.rect, width: 300 });
    expect(embeddedEditorInView(view, resized, visible, window, 1).view).toBe(view);
  });

  it('restores its authored framing when editing ends', () => {
    const { view } = embeddedEditorInView(EMBEDDED_AT_AUTHORED, drawnEditor, visible, window, 1);
    const ended = embeddedEditorInView(view, undefined, visible, window, 1);
    expect(ended.framing).toEqual(authored);
    expect(ended.editorOnCanvas).toBeUndefined();
  });
});
