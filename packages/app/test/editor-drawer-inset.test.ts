// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dockInset, watchDockInset } from '../src/editor-drawer-inset';

const container = { top: 100, right: 1100, bottom: 900, left: 100 };

describe('the band the Editor Drawer keeps clear of the Command Dock', () => {
  it('is the Dock’s depth from the edge it is docked to, and a gap', () => {
    expect(dockInset('top', container, { top: 112, right: 700, bottom: 156, left: 400 })).toEqual({
      top: 64,
    });
    expect(
      dockInset('bottom', container, { top: 844, right: 700, bottom: 888, left: 400 }),
    ).toEqual({ bottom: 64 });
    expect(dockInset('left', container, { top: 300, right: 156, bottom: 600, left: 112 })).toEqual({
      left: 64,
    });
    expect(
      dockInset('right', container, { top: 300, right: 1088, bottom: 600, left: 1044 }),
    ).toEqual({ right: 64 });
  });

  it('keeps clear of nothing where the Dock names no edge', () => {
    expect(dockInset(undefined, container, { top: 0, right: 0, bottom: 0, left: 0 })).toEqual({});
  });
});

/** Every element each live observer watches, so a test can say which of them resized. */
const watched = new Map<Element, Set<() => void>>();
const resize = (element: Element): void => {
  for (const callback of watched.get(element) ?? []) callback();
};

/** Fix the rect jsdom, which has no layout, answers for `element`. */
const placed = (element: HTMLElement, rect: Edges): void => {
  element.getBoundingClientRect = () =>
    DOMRect.fromRect({
      x: rect.left,
      y: rect.top,
      width: rect.right - rect.left,
      height: rect.bottom - rect.top,
    });
};

interface Edges {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

const topDock = (): HTMLElement => {
  const dock = document.createElement('div');
  dock.className = 'command-dock';
  dock.dataset['edge'] = 'top';
  placed(dock, { top: 112, right: 700, bottom: 156, left: 400 });
  return dock;
};

describe('watching the band the Command Dock occupies', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        readonly #callback: () => void;
        readonly #elements = new Set<Element>();
        constructor(callback: () => void) {
          this.#callback = callback;
        }
        observe(element: Element): void {
          this.#elements.add(element);
          const callbacks = watched.get(element) ?? new Set();
          callbacks.add(this.#callback);
          watched.set(element, callbacks);
        }
        unobserve(element: Element): void {
          this.#elements.delete(element);
          watched.get(element)?.delete(this.#callback);
        }
        disconnect(): void {
          for (const element of this.#elements) watched.get(element)?.delete(this.#callback);
          this.#elements.clear();
        }
      },
    );
  });

  afterEach(() => {
    watched.clear();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const canvas = (): HTMLElement => {
    const element = document.createElement('div');
    placed(element, container);
    document.body.append(element);
    return element;
  };

  it('measures again when the Dock itself grows', () => {
    const element = canvas();
    const dock = topDock();
    element.append(dock);
    const onChange = vi.fn();
    const stop = watchDockInset(element, onChange);
    expect(onChange).toHaveBeenLastCalledWith({ top: 64 });

    placed(dock, { top: 112, right: 700, bottom: 256, left: 400 });
    resize(dock);

    expect(onChange).toHaveBeenLastCalledWith({ top: 164 });
    stop?.();
  });

  it('measures again when the Dock is drawn or goes', async () => {
    const element = canvas();
    const onChange = vi.fn();
    const stop = watchDockInset(element, onChange);
    expect(onChange).toHaveBeenLastCalledWith({});

    const dock = topDock();
    element.append(dock);
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ top: 64 }));

    dock.remove();
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith({}));
    stop?.();
  });
});
