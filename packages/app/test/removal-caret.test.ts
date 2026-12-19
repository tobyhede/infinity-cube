// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { caretToCanvasOnceUndrawn, UNDRAWN_WATCH_MS } from '../src/removal-caret';

/** A canvas drawing one node per id. */
const drawCanvas = (...nodeIds: string[]) => {
  const canvas = document.createElement('div');
  canvas.className = 'react-flow';
  canvas.tabIndex = -1;
  const nodes = nodeIds.map((id) => {
    const node = document.createElement('div');
    node.className = 'react-flow__node';
    node.dataset['id'] = id;
    node.tabIndex = 0;
    canvas.append(node);
    return node;
  });
  document.body.append(canvas);
  return { canvas, nodes };
};

/** Lets the mutation observers run. */
const mutationsDelivered = () => Promise.resolve();

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('the caret once Remove from Map takes nodes off the canvas', () => {
  it('goes to the canvas when the last removed node leaves and drops it on body', async () => {
    const { canvas, nodes } = drawCanvas('embedded:parent:a', 'embedded:parent:b');
    // Another canvas still draws `a`, which must not count as `a` still drawn here.
    drawCanvas('embedded:parent:a');
    const [a, b] = nodes;
    a?.focus();

    caretToCanvasOnceUndrawn(canvas, ['embedded:parent:a', 'embedded:parent:b']);
    b?.remove();
    await mutationsDelivered();
    expect(a).toHaveFocus();

    a?.remove();
    await mutationsDelivered();
    expect(canvas).toHaveFocus();
  });

  it('leaves a caret that rests on a live element where it is', async () => {
    const { canvas, nodes } = drawCanvas('a');
    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    elsewhere.focus();

    caretToCanvasOnceUndrawn(canvas, ['a']);
    nodes[0]?.remove();
    await mutationsDelivered();

    expect(elsewhere).toHaveFocus();
  });

  it('stops watching once its time is up, though the node is still drawn', async () => {
    vi.useFakeTimers();
    const { canvas, nodes } = drawCanvas('a');
    nodes[0]?.focus();

    caretToCanvasOnceUndrawn(canvas, ['a']);
    vi.advanceTimersByTime(UNDRAWN_WATCH_MS);
    nodes[0]?.remove();
    await mutationsDelivered();

    expect(document.activeElement).toBe(document.body);
  });
});
