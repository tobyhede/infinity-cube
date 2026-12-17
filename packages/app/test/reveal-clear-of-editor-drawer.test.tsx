import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Viewport } from '@xyflow/react';
import type { EditorDrawerSide } from '@project/ui';
import type { ClaimChain, Embedding } from '../src/plugin-host/claim-chain';
import { NO_CLAIMS } from '../src/plugin-host/claim-chain';
import {
  panClearOfEditorDrawer,
  revealClearOfEditorDrawer,
} from '../src/reveal-clear-of-editor-drawer';
import { useRevealClearOfEditorDrawer } from '../src/use-reveal-clear-of-editor-drawer';

type Box = { left: number; right: number; top: number; bottom: number };

const canvasBox = { left: 0, top: 0, right: 1000, bottom: 600 };

const rightEditorDrawer = { ...canvasBox, left: 600 };
const leftEditorDrawer = { ...canvasBox, right: 400 };
const toolbarOf = (resource: Box) => ({
  ...resource,
  top: resource.top - 30,
  bottom: resource.top - 4,
});

describe('panClearOfEditorDrawer', () => {
  it.each([
    {
      name: 'leaves 24px beside an Editor Drawer docked on the right',
      editorDrawer: rightEditorDrawer,
      side: 'right' as const,
      resource: { left: 500, right: 700, top: 40, bottom: 200 },
      x: -124,
    },
    {
      name: 'leaves 24px beside an Editor Drawer docked on the left',
      editorDrawer: leftEditorDrawer,
      side: 'left' as const,
      resource: { left: 300, right: 500, top: 40, bottom: 200 },
      x: 124,
    },
    {
      name: 'leaves a Resource already clear of the Editor Drawer where it is',
      editorDrawer: rightEditorDrawer,
      side: 'right' as const,
      resource: { left: 100, right: 300, top: 40, bottom: 200 },
      x: 0,
    },
    {
      name: 'leaves a Resource whose toolbar is above the canvas where it is',
      editorDrawer: rightEditorDrawer,
      side: 'right' as const,
      resource: { left: 100, right: 300, top: -100, bottom: 200 },
      x: 0,
    },
    {
      name: 'keeps the full Resource visible with only 8px available beside the Editor Drawer',
      editorDrawer: rightEditorDrawer,
      side: 'right' as const,
      resource: { left: 20, right: 612, top: 40, bottom: 200 },
      x: -20,
    },
    {
      name: 'shows the start of a Resource wider than the canvas beside the Editor Drawer',
      editorDrawer: rightEditorDrawer,
      side: 'right' as const,
      resource: { left: 200, right: 1200, top: 40, bottom: 200 },
      x: -200,
    },
    {
      name: 'leaves the camera alone when the Editor Drawer fills the canvas',
      editorDrawer: canvasBox,
      side: 'left' as const,
      resource: { left: 300, right: 500, top: 40, bottom: 200 },
      x: 0,
    },
  ])('$name', ({ editorDrawer, side, resource, x }) => {
    expect(
      panClearOfEditorDrawer(canvasBox, editorDrawer, side, resource, toolbarOf(resource)),
    ).toBe(x);
  });
  it('measures available clearance from the toolbar when it extends past the Resource', () => {
    const resource = { left: 300, right: 500, top: 40, bottom: 200 };
    const toolbar = { ...toolbarOf(resource), left: 285 };
    expect(panClearOfEditorDrawer(canvasBox, leftEditorDrawer, 'left', resource, toolbar)).toBe(
      139,
    );
  });
});

describe('revealClearOfEditorDrawer', () => {
  const under = { left: 500, right: 700, top: 40, bottom: 200 };
  const clear = { left: 100, right: 300, top: 40, bottom: 200 };
  const measured = (resource: Box) => ({
    canvas: canvasBox,
    editorDrawer: rightEditorDrawer,
    resource,
    toolbar: toolbarOf(resource),
  });
  const request = { editId: 'edit-1', resource: 'A', side: 'right' as const };

  it('pans a Resource under the Editor Drawer clear of it, and remembers the reveal', () => {
    expect(revealClearOfEditorDrawer(undefined, request, measured(under))).toEqual({
      revealed: { editId: 'edit-1', resource: 'A' },
      pan: -124,
    });
  });

  it('remembers the reveal without a pan for a Resource already clear', () => {
    expect(revealClearOfEditorDrawer(undefined, request, measured(clear))).toEqual({
      revealed: { editId: 'edit-1', resource: 'A' },
    });
  });

  it('pans no more for an edit and Resource already revealed', () => {
    const revealed = { editId: 'edit-1', resource: 'A' };
    expect(revealClearOfEditorDrawer(revealed, request, measured(under))).toEqual({ revealed });
  });

  it('reveals again for a new edit, or a new Resource in the same edit', () => {
    const revealed = { editId: 'edit-1', resource: 'A' };
    expect(
      revealClearOfEditorDrawer(revealed, { ...request, editId: 'edit-2' }, measured(under)),
    ).toEqual({ revealed: { editId: 'edit-2', resource: 'A' }, pan: -124 });
    expect(
      revealClearOfEditorDrawer(revealed, { ...request, resource: 'B' }, measured(under)),
    ).toEqual({ revealed: { editId: 'edit-1', resource: 'B' }, pan: -124 });
  });

  it('keeps the vertical position when only the toolbar extends above a bottom Dock', () => {
    const resource = { left: 500, right: 700, top: 400, bottom: 560 };
    expect(
      revealClearOfEditorDrawer(undefined, request, {
        ...measured(resource),
        toolbar: { ...toolbarOf(resource), left: 300 },
        dock: { edge: 'bottom', bounds: { left: 170, right: 340, top: 500, bottom: 580 } },
      }),
    ).toEqual({ revealed: { editId: 'edit-1', resource: 'A' }, pan: -124 });
  });

  it('reveals the drawing above a stacked editor without horizontal drift', () => {
    const resource = { left: 100, right: 300, top: 290, bottom: 470 };
    expect(
      revealClearOfEditorDrawer(undefined, request, {
        ...measured(resource),
        canvas: { ...canvasBox, bottom: 400 },
        editorDrawer: { ...canvasBox, top: 401 },
      }),
    ).toEqual({ revealed: { editId: 'edit-1', resource: 'A' }, panY: -94 });
  });

  it('waits, revealing nothing, while the Resource is not yet drawn', () => {
    const revealed = { editId: 'edit-0', resource: 'A' };
    expect(revealClearOfEditorDrawer(revealed, request, undefined)).toEqual({ revealed });
    expect(revealClearOfEditorDrawer(undefined, request, undefined)).toEqual({
      revealed: undefined,
    });
  });
});

const boxed = <T extends HTMLElement>(element: T, box: Box): T => {
  element.getBoundingClientRect = () =>
    new DOMRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
  return element;
};

const node = (id: string, box: Box) => {
  const element = boxed(document.createElement('div'), box);
  element.className = 'react-flow__node';
  element.dataset['id'] = id;
  return element;
};

const rail = (id: string, box: Box) => {
  const element = boxed(document.createElement('div'), box);
  element.setAttribute('data-resource-rail-for', id);
  return element;
};

const drawing = (resource: string): Embedding[number] => ({ resource, key: Symbol(resource) });

function fakeGate(holders: readonly Embedding[] = []) {
  let state: ClaimChain = { ...NO_CLAIMS, holders };
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    hold: (next: readonly Embedding[]) => {
      state = { ...NO_CLAIMS, holders: next };
      for (const listener of listeners) listener();
    },
  };
}

describe('useRevealClearOfEditorDrawer', () => {
  let view: Viewport;
  let canvas: HTMLDivElement;
  let docked: HTMLDivElement;
  const setViewport = vi.fn((next: Viewport) => {
    view = next;
    return Promise.resolve(true);
  });
  const getViewport = () => view;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    view = { x: 0, y: 0, zoom: 2 };
    setViewport.mockClear();
    canvas = boxed(document.createElement('div'), canvasBox);
    canvas.className = 'react-flow';
    docked = boxed(document.createElement('div'), { ...canvasBox, left: 600 });
    document.body.append(canvas, docked);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  const draw = (id: string, box: Box, into: HTMLElement = canvas) => {
    into.append(node(id, box), rail(id, { ...box, top: box.top - 30, bottom: box.top - 4 }));
  };

  const reveal = (initial: {
    editId?: string;
    moving?: boolean;
    side?: EditorDrawerSide;
    gate: ReturnType<typeof fakeGate>;
  }) =>
    renderHook(
      (props: { editId: string | undefined; moving: boolean | undefined }) =>
        useRevealClearOfEditorDrawer({
          canvas: { current: canvas },
          editorDrawer: { element: docked, side: initial.side ?? 'right' },
          editId: props.editId,
          gate: initial.gate,
          moving: props.moving ?? false,
          getViewport,
          setViewport,
        }),
      { initialProps: { editId: initial.editId, moving: initial.moving } },
    );

  it.each([
    [100, -60],
    [350, 0],
  ])('uses actual bottom Dock overlap at x=%i', (left, y) => {
    const area = document.createElement('div');
    area.className = 'graph-area';
    const dock = boxed(document.createElement('div'), {
      left,
      right: left + 200,
      top: 500,
      bottom: 580,
    });
    dock.className = 'command-dock';
    dock.dataset['edge'] = 'bottom';
    area.append(canvas, dock);
    document.body.append(area);
    draw('A', { left: 100, right: 300, top: 400, bottom: 560 });
    reveal({ editId: 'edit-1', gate: fakeGate([[drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    expect(view).toEqual({ x: 0, y, zoom: 2 });
  });

  const overlaps = (a: Box, b: Box) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  it.each([
    {
      edge: 'top',
      when: 'beside the Resource',
      side: 'right' as const,
      mapShare: { ...canvasBox, right: 600 },
      pane: { ...canvasBox, left: 600 },
      dock: { left: 0, right: 560, top: 8, bottom: 56 },
      resource: { left: 100, right: 300, top: 0, bottom: 160 },
    },
    {
      edge: 'right',
      when: 'beside the Resource',
      side: 'right' as const,
      mapShare: { ...canvasBox, right: 600 },
      pane: { ...canvasBox, left: 600 },
      dock: { left: 540, right: 592, top: 100, bottom: 400 },
      resource: { left: 400, right: 590, top: 150, bottom: 300 },
    },
    {
      edge: 'left',
      when: 'beside the Resource',
      side: 'left' as const,
      mapShare: { ...canvasBox, left: 400 },
      pane: { ...canvasBox, right: 400 },
      dock: { left: 408, right: 460, top: 100, bottom: 400 },
      resource: { left: 410, right: 600, top: 150, bottom: 300 },
    },
    {
      edge: 'bottom',
      when: 'beside the Resource',
      side: 'right' as const,
      mapShare: { ...canvasBox, right: 600 },
      pane: { ...canvasBox, left: 600 },
      dock: { left: 40, right: 560, top: 544, bottom: 592 },
      resource: { left: 100, right: 300, top: 400, bottom: 560 },
    },
    {
      edge: 'right',
      when: 'after a vertical pan beside the Editor Pane',
      side: 'right' as const,
      mapShare: { ...canvasBox, right: 600 },
      pane: { ...canvasBox, left: 600 },
      dock: { left: 540, right: 592, top: 100, bottom: 400 },
      resource: { left: 400, right: 560, top: 20, bottom: 95 },
    },
    {
      edge: 'left',
      when: 'after a vertical pan above a stacked Editor Pane',
      side: 'right' as const,
      mapShare: { ...canvasBox, bottom: 400 },
      pane: { ...canvasBox, top: 400 },
      dock: { left: 16, right: 68, top: 16, bottom: 316 },
      resource: { left: 20, right: 220, top: 420, bottom: 600 },
    },
  ])(
    'reveals the Resource and its toolbar clear of a Command Dock on the $edge edge of the Map $when',
    ({ edge, side, mapShare, pane, dock, resource }) => {
      canvas = boxed(canvas, mapShare);
      docked = boxed(docked, pane);
      const area = document.createElement('div');
      area.className = 'graph-area';
      const dockElement = boxed(document.createElement('div'), dock);
      dockElement.className = 'command-dock';
      dockElement.dataset['edge'] = edge;
      area.append(canvas, dockElement);
      document.body.append(area);
      draw('A', resource);
      reveal({ editId: 'edit-1', side, gate: fakeGate([[drawing('A')]]) });
      vi.advanceTimersToNextFrame();
      const moved = (box: Box) => ({
        left: box.left + view.x,
        right: box.right + view.x,
        top: box.top + view.y,
        bottom: box.bottom + view.y,
      });
      for (const box of [resource, toolbarOf(resource)].map(moved)) {
        expect(overlaps(box, dock)).toBe(false);
        expect(box.left).toBeGreaterThanOrEqual(mapShare.left);
        expect(box.right).toBeLessThanOrEqual(mapShare.right);
        expect(box.top).toBeGreaterThanOrEqual(mapShare.top);
        expect(box.bottom).toBeLessThanOrEqual(mapShare.bottom);
      }
    },
  );

  it.each([
    {
      name: 'keeps the height of a Resource whose toolbar is in view beside the Editor Pane',
      pane: { ...canvasBox, left: 600 },
      resource: { left: 100, right: 300, top: 40, bottom: 200 },
      calls: [],
    },
    {
      name: 'pans down beside the Editor Pane only as far as brings the toolbar into view',
      pane: { ...canvasBox, left: 600 },
      resource: { left: 100, right: 300, top: 10, bottom: 200 },
      calls: [[{ x: 0, y: 20, zoom: 2 }]],
    },
    {
      name: 'leaves the camera still when the Editor Pane takes the whole width',
      pane: canvasBox,
      resource: { left: 100, right: 300, top: 10, bottom: 200 },
      calls: [],
    },
  ])('$name', ({ pane, resource, calls }) => {
    docked = boxed(docked, pane);
    draw('A', resource);
    reveal({ editId: 'edit-1', gate: fakeGate([[drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual(calls);
  });

  it('pans the edited Resource just clear of the Editor Drawer, across only, keeping the zoom', () => {
    draw('A', { left: 500, right: 700, top: 40, bottom: 200 });
    reveal({ editId: 'edit-1', gate: fakeGate([[drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual([[{ x: -124, y: 0, zoom: 2 }]]);
  });

  it('pans clear of the Editor Drawer on the side it reports', () => {
    docked = boxed(docked, { ...canvasBox, right: 400 });
    draw('A', { left: 300, right: 500, top: 40, bottom: 200 });
    reveal({ editId: 'edit-1', side: 'left', gate: fakeGate([[drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual([[{ x: 124, y: 0, zoom: 2 }]]);
  });

  it('pans for a second edit begun while the Editor Drawer is already open', () => {
    draw('A', { left: 100, right: 300, top: 40, bottom: 200 });
    draw('B', { left: 650, right: 850, top: 40, bottom: 200 });
    const gate = fakeGate([[drawing('A')]]);
    const { rerender } = reveal({ editId: 'edit-1', gate });
    vi.advanceTimersToNextFrame();
    expect(setViewport).not.toHaveBeenCalled();
    act(() => gate.hold([[drawing('B')]]));
    rerender({ editId: 'edit-2', moving: false });
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual([[{ x: -274, y: 0, zoom: 2 }]]);
  });

  it('waits for a moving camera to come to rest, then pans once from where it rests', () => {
    draw('A', { left: 500, right: 700, top: 40, bottom: 200 });
    const { rerender } = reveal({
      editId: 'edit-1',
      moving: true,
      gate: fakeGate([[drawing('A')]]),
    });
    vi.advanceTimersToNextFrame();
    expect(setViewport).not.toHaveBeenCalled();
    view = { x: 40, y: 7, zoom: 2 };
    rerender({ editId: 'edit-1', moving: false });
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual([[{ x: -84, y: 7, zoom: 2 }]]);
    rerender({ editId: 'edit-1', moving: true });
    rerender({ editId: 'edit-1', moving: false });
    vi.advanceTimersToNextFrame();
    expect(setViewport).toHaveBeenCalledTimes(1);
  });

  it('pans the edited placement inside its Open Space Resource', () => {
    draw('S', canvasBox);
    draw('embedded:S:A', { left: 700, right: 900, top: 40, bottom: 200 });
    draw('embedded:T:A', { left: 100, right: 300, top: 40, bottom: 200 });
    reveal({ editId: 'edit-1', gate: fakeGate([[drawing('S'), drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual([[{ x: -324, y: 0, zoom: 2 }]]);
  });

  it('reveals once when a missing toolbar returns after the edit begins', async () => {
    const box = { left: 500, right: 800, top: 40, bottom: 200 };
    canvas.append(node('A', box));
    reveal({ editId: 'edit-1', gate: fakeGate([[drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    expect(setViewport).not.toHaveBeenCalled();
    canvas.append(rail('A', box));
    await Promise.resolve();
    vi.advanceTimersToNextFrame();
    canvas.append(document.createElement('div'));
    await Promise.resolve();
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual([[{ x: -224, y: 0, zoom: 2 }]]);
  });

  it('waits for the edited placement or its toolbar without scheduling frames for other drawings', async () => {
    const box = { left: 500, right: 800, top: 40, bottom: 200 };
    canvas.append(node('A', box));
    reveal({ editId: 'edit-1', gate: fakeGate([[drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    const frames = vi.spyOn(window, 'requestAnimationFrame');
    try {
      draw('B', box);
      await Promise.resolve();
      expect(frames).not.toHaveBeenCalled();

      const portal = document.createElement('div');
      portal.append(rail('A', box));
      canvas.append(portal);
      await Promise.resolve();
      vi.advanceTimersToNextFrame();
      expect(setViewport.mock.calls).toEqual([[{ x: -224, y: 0, zoom: 2 }]]);
    } finally {
      frames.mockRestore();
    }
  });

  it('cancels a pending reveal when the edit ends before its toolbar returns', async () => {
    const box = { left: 500, right: 800, top: 40, bottom: 200 };
    canvas.append(node('A', box));
    const { rerender } = reveal({ editId: 'edit-1', gate: fakeGate([[drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    canvas.append(rail('A', box));
    await Promise.resolve();
    rerender({ editId: undefined, moving: false });
    vi.advanceTimersToNextFrame();
    expect(setViewport).not.toHaveBeenCalled();
  });

  it('pans once the Claim is held, when it lands after the Editor Drawer opens', () => {
    draw('A', { left: 500, right: 700, top: 40, bottom: 200 });
    const gate = fakeGate();
    reveal({ editId: 'edit-1', gate });
    vi.advanceTimersToNextFrame();
    expect(setViewport).not.toHaveBeenCalled();
    act(() => gate.hold([[drawing('A')]]));
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual([[{ x: -124, y: 0, zoom: 2 }]]);
  });

  it('measures this canvas’s own drawing, not a copy in a drawn Map', () => {
    const nested = document.createElement('div');
    nested.className = 'react-flow';
    canvas.append(nested);
    draw('A', { left: 900, right: 990, top: 40, bottom: 100 }, nested);
    draw('A', { left: 500, right: 700, top: 40, bottom: 200 });
    reveal({ editId: 'edit-1', gate: fakeGate([[drawing('A')]]) });
    vi.advanceTimersToNextFrame();
    expect(setViewport.mock.calls).toEqual([[{ x: -124, y: 0, zoom: 2 }]]);
  });
});
