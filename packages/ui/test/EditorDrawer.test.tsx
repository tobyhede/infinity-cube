import { useState, type ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  EditorDrawer,
  type EditorDrawerFrame,
  type EditorDrawerProps,
  type EditorDrawerStorage,
} from '../src/index';

/**
 * The width jsdom reports for the container. It lays nothing out, so resizing
 * by the edge is proved in a browser, by `ladle-e2e/editor-drawer.spec.ts`.
 */
const CONTAINER_WIDTH = 1200;

beforeAll(() => {
  vi.stubGlobal('PointerEvent', MouseEvent);
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {
        return undefined;
      }
      unobserve(): void {
        return undefined;
      }
      disconnect(): void {
        return undefined;
      }
    },
  );
});

afterAll(() => vi.unstubAllGlobals());

/** A store that remembers, as a browser's does. */
const memory = (
  initial: Record<string, string> = {},
): EditorDrawerStorage & {
  readonly kept: Map<string, string>;
} => {
  const kept = new Map(Object.entries(initial));
  return {
    kept,
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => {
      kept.set(key, value);
    },
  };
};

/** The drawer over a container with a control behind it, as the canvas is. */
function Over({
  storage = null,
  open = true,
  inset = {},
  onFrame,
  children = <textarea aria-label="Source" />,
}: {
  readonly onFrame?: EditorDrawerProps['onFrame'];
  readonly storage?: EditorDrawerProps['storage'];
  readonly inset?: EditorDrawerProps['inset'];
  readonly open?: boolean;
  readonly children?: ReactNode;
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const measured = (element: HTMLDivElement | null): void => {
    if (element !== null) {
      Object.defineProperty(element, 'clientWidth', { value: CONTAINER_WIDTH });
      element.getBoundingClientRect = () => new DOMRect(0, 0, CONTAINER_WIDTH, 800);
    }
    setContainer(element);
  };
  return (
    <div ref={measured} style={{ position: 'relative' }}>
      <button type="button">Behind</button>
      <EditorDrawer
        open={open}
        label="Editing Field notes"
        heading="Field notes"
        commands={<button type="button">Save</button>}
        container={container}
        storage={storage}
        inset={inset}
        onFrame={onFrame}
      >
        {children}
      </EditorDrawer>
    </div>
  );
}

const region = () => screen.getByRole('region', { name: 'Editing Field notes' });
const edge = () => screen.getByRole('separator', { name: 'Resize editor' });

describe('EditorDrawer', () => {
  it('is a region named by its owner, headed by what it is given, around the editor and its commands', () => {
    render(<Over />);

    expect(region()).toContainElement(screen.getByText('Field notes'));
    expect(region()).toContainElement(screen.getByRole('textbox', { name: 'Source' }));
    expect(region()).toContainElement(screen.getByRole('button', { name: 'Save' }));
  });

  it('draws nothing until its owner opens it', () => {
    render(<Over open={false} />);

    expect(screen.queryByRole('region', { name: 'Editing Field notes' })).toBeNull();
  });

  it('is non-modal and traps no focus: what is behind it stays reachable and nothing is made inert', () => {
    render(<Over />);

    const behind = screen.getByRole('button', { name: 'Behind' });
    expect(behind.closest('[inert], [aria-hidden="true"]')).toBeNull();
    screen.getByRole('textbox', { name: 'Source' }).focus();
    behind.focus();
    expect(behind).toHaveFocus();
    expect(region()).toBeVisible();
  });

  it('moves no focus when it opens, leaving the caret to the editor', () => {
    render(<Over />);

    expect(region().contains(document.activeElement)).toBe(false);
  });

  it('stays up on Escape and on a press outside it', () => {
    render(<Over />);

    screen.getByRole('textbox', { name: 'Source' }).focus();
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Source' }), { key: 'Escape' });
    expect(region()).toBeVisible();

    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    expect(region()).toBeVisible();
  });

  it('reports the frame it is docked in and its side, again when moved, and nothing once gone', () => {
    const onFrame = vi.fn<NonNullable<EditorDrawerProps['onFrame']>>();
    const drawn = render(<Over onFrame={onFrame} />);
    const frame = onFrame.mock.lastCall?.[0];
    expect(frame?.side).toBe('right');
    expect(frame?.element.contains(region())).toBe(true);
    onFrame.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Dock editor on the left' }));
    expect(onFrame).not.toHaveBeenCalledWith(null);
    const moved = onFrame.mock.lastCall?.[0];
    expect(moved?.side).toBe('left');
    expect(moved?.element.contains(region())).toBe(true);

    drawn.unmount();
    expect(onFrame).toHaveBeenLastCalledWith(null);
  });

  it('reports an already mounted panel to a new listener and clears it when the listener is removed', () => {
    const onFrame = vi.fn<NonNullable<EditorDrawerProps['onFrame']>>();
    const drawn = render(<Over />);
    drawn.rerender(<Over onFrame={onFrame} />);
    expect(onFrame.mock.lastCall?.[0]?.element).toContainElement(region());

    drawn.rerender(<Over />);
    expect(onFrame).toHaveBeenLastCalledWith(null);
  });

  it('lets an owner keep the reported frame in state through an inline callback', () => {
    function Owner() {
      const [frame, setFrame] = useState<EditorDrawerFrame | null>(null);
      return (
        <>
          <output aria-label="Reported side">{frame?.side}</output>
          <Over onFrame={(next) => setFrame(next)} />
        </>
      );
    }

    render(<Owner />);
    const side = screen.getByRole('status', { name: 'Reported side' });
    expect(side).toHaveTextContent('right');
    fireEvent.click(screen.getByRole('button', { name: 'Dock editor on the left' }));
    expect(side).toHaveTextContent('left');
  });

  it('docks to the right until moved to the left, and remembers the side', () => {
    const storage = memory();
    const first = render(<Over storage={storage} />);

    expect(region()).toHaveAttribute('data-side', 'right');
    fireEvent.click(screen.getByRole('button', { name: 'Dock editor on the left' }));
    expect(region()).toHaveAttribute('data-side', 'left');
    expect(screen.getByRole('button', { name: 'Dock editor on the right' })).toBeVisible();

    first.unmount();
    render(<Over storage={storage} />);
    expect(region()).toHaveAttribute('data-side', 'left');
  });

  it('counts only the width its inset leaves: under 36rem of it there is no side to choose', () => {
    const first = render(<Over inset={{ top: 68 }} />);
    expect(screen.getByRole('button', { name: 'Dock editor on the left' })).toBeVisible();

    first.unmount();
    render(<Over inset={{ left: 700 }} />);
    expect(screen.queryByRole('button', { name: /^Dock editor/ })).toBeNull();
  });

  it.each([
    ['is empty', memory()],
    [
      'holds something else',
      memory({
        'infinity-cube.editor-drawer.side': 'up',
        'infinity-cube.editor-drawer.width': 'wide',
      }),
    ],
    [
      'throws',
      {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      } satisfies EditorDrawerStorage,
    ],
  ])('draws on the right with its edge, and still moves, when storage %s', (_, storage) => {
    render(<Over storage={storage} />);

    expect(region()).toHaveAttribute('data-side', 'right');
    expect(edge()).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Dock editor on the left' }));
    expect(region()).toHaveAttribute('data-side', 'left');
  });
});
