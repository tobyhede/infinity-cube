import { render } from '@testing-library/react';
import { ReactFlowProvider, useStoreApi, type Node } from '@xyflow/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { uuidSchema } from '@project/core';
import { CanvasContinuation } from '../src/components/CanvasContinuation';
import type { Continuation, ContinuationState, PendingContinuation } from '../src/continuation';

/**
 * A `reveal` continuation moves the camera and focuses its Resource, and the
 * focus does not wait on the move.
 *
 * React Flow's own provider is mounted without a `<ReactFlow>` inside it, so
 * there is no pan-zoom instance and the Resource is never measured: the
 * `fitView` the adapter issues stays queued and its Promise never settles,
 * which is what a superseded move answers at the pinned release (ADR 0043).
 * What is under test is which move the adapter queues and whether it focuses
 * regardless of that move's fate.
 */

const RESOURCE = uuidSchema.parse('00000000-0000-4000-8000-000000000002');

const holding = (pending: PendingContinuation): Continuation => {
  let state: ContinuationState = { pending };
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    request: (next) => {
      state = { pending: next };
    },
    take: () => {
      state = { pending: null };
    },
    dispose: () => undefined,
  };
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('a reveal continuation', () => {
  it('focuses its Resource without waiting for the camera move to settle', () => {
    const canvas = document.createElement('div');
    canvas.className = 'react-flow';
    document.body.append(canvas);
    const node = document.createElement('div');
    node.className = 'react-flow__node';
    node.dataset['id'] = RESOURCE;
    node.tabIndex = 0;
    canvas.append(node);
    const outside = node.cloneNode();
    document.body.prepend(outside);
    const continuation = holding({
      target: { kind: 'resource', resourceId: RESOURCE },
      select: true,
      then: 'reveal',
    });
    const onSelectResource = vi.fn();
    const initialNodes: Node[] = [{ id: RESOURCE, position: { x: 0, y: 0 }, data: {} }];
    let store: ReturnType<typeof useStoreApi> | undefined;
    const StoreProbe = () => {
      store = useStoreApi();
      return null;
    };

    render(
      <ReactFlowProvider initialNodes={initialNodes}>
        <StoreProbe />
        <CanvasContinuation
          continuation={continuation}
          onSelectResource={onSelectResource}
          onSelectEdge={vi.fn()}
        />
      </ReactFlowProvider>,
    );

    expect(store?.getState().fitViewQueued).toBe(true);
    expect(store?.getState().fitViewOptions?.nodes).toEqual([{ id: RESOURCE }]);
    expect(onSelectResource).toHaveBeenCalledWith(RESOURCE);
    expect(document.activeElement).toBe(node);
    expect(continuation.getState().pending).toBeNull();
  });
  it('reaches the requesting drawing when the same Resource is drawn twice', () => {
    const canvas = document.createElement('div');
    canvas.className = 'react-flow';
    document.body.append(canvas);
    const nodes = ['left', 'right'].map((occurrence) => {
      const node = document.createElement('div');
      node.className = 'react-flow__node';
      node.dataset['id'] = `${occurrence}:${RESOURCE}`;
      node.tabIndex = 0;
      canvas.append(node);
      return node;
    });
    const continuation = holding({
      target: { kind: 'resource', resourceId: RESOURCE },
      select: true,
      then: 'focus',
    });
    const selected = vi.fn();
    render(
      <ReactFlowProvider>
        <CanvasContinuation
          continuation={continuation}
          onSelectResource={selected}
          onSelectEdge={vi.fn()}
          resourceNodeId={(resourceId) => `right:${resourceId}`}
        />
      </ReactFlowProvider>,
    );
    expect(document.activeElement).toBe(nodes[1]);
    expect(selected).toHaveBeenCalledWith(RESOURCE);
    expect(continuation.getState().pending).toBeNull();
  });
});

describe('a focus continuation', () => {
  /**
   * A `focus` continuation leaves the caret with an author who has moved to
   * another control. A control that was disabled while it held the caret is
   * not one: a Delete disables the question's own button as it runs, and
   * WebKit leaves `document.activeElement` on it where Chromium moves it to
   * `body`, so without this the caret was lost when the question closed.
   */
  it.each([
    ['takes the caret from a control disabled while it held it', true],
    ['leaves the caret on a control the author can still use', false],
  ])('%s', (_name, disabled) => {
    const canvas = document.createElement('div');
    canvas.className = 'react-flow';
    const node = document.createElement('div');
    node.className = 'react-flow__node';
    node.dataset['id'] = RESOURCE;
    node.tabIndex = 0;
    canvas.append(node);
    const control = document.createElement('button');
    document.body.append(canvas, control);
    control.focus();
    control.disabled = disabled;
    expect(document.activeElement).toBe(control);

    render(
      <ReactFlowProvider>
        <CanvasContinuation
          continuation={holding({
            target: { kind: 'resource', resourceId: RESOURCE },
            select: false,
            then: 'focus',
          })}
          onSelectResource={vi.fn()}
          onSelectEdge={vi.fn()}
          resourceNodeId={(resourceId) => resourceId}
        />
      </ReactFlowProvider>,
    );

    expect(document.activeElement).toBe(disabled ? node : control);
  });

  it.each(['left', 'right'])('resolves the %s Edge until that drawing disappears', (side) => {
    const graphId = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
    const to = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
    const edge = { from: RESOURCE, to };
    const canvas = document.createElement('div');
    canvas.className = 'react-flow';
    document.body.append(canvas);
    const edges = ['left', 'right'].map((id) => {
      const element = document.createElement('div');
      element.className = 'react-flow__edge';
      element.dataset['id'] = id;
      element.tabIndex = -1;
      canvas.append(element);
      return {
        id,
        type: 'embedded',
        source: id + RESOURCE,
        target: id + to,
        data: { graphId, resourceEdge: edge },
      };
    });
    const pending = {
      target: { kind: 'edge', graphId, edge },
      select: false,
      then: 'focus',
    } as const;
    const show = (continuation: Continuation) => (
      <ReactFlowProvider initialEdges={edges}>
        <CanvasContinuation
          continuation={continuation}
          onSelectEdge={vi.fn()}
          onSelectResource={vi.fn()}
          resourceNodeId={(id) => side + id}
        />
      </ReactFlowProvider>
    );
    const view = render(show(holding(pending)));
    const local = canvas.querySelector(`[data-id="${side}"]`);
    expect(local).toHaveFocus();
    local?.remove();
    const waiting = holding(pending);
    view.rerender(show(waiting));
    expect(waiting.getState().pending).toEqual(pending);
    expect(document.body).toHaveFocus();
  });
});
