import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  clampResourceBorderOpacity,
  DEFAULT_RESOURCE_BORDER,
  ResourceBorderMenu,
  type ResourceBorder,
} from '../src/ResourceBorderMenu';
import { Toolbar } from '../src/components/toolbar';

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

function Harness({
  initial,
  onChange,
}: {
  readonly initial: ResourceBorder;
  readonly onChange: (border: ResourceBorder) => void;
}) {
  const [border, setBorder] = useState(initial);
  return (
    <Toolbar aria-label="Resource Notes">
      <ResourceBorderMenu
        name="Notes"
        value={border}
        onValueChange={(next) => {
          setBorder(next);
          onChange(next);
        }}
        defaultOpen
      />
    </Toolbar>
  );
}

/**
 * Rendered inside an asynchronous `act`: Base UI's slider thumb measures itself
 * on a microtask its mount queues (`packages/app/test/settled-mount.ts`).
 */
const mount = async (initial: ResourceBorder = DEFAULT_RESOURCE_BORDER) => {
  const onChange = vi.fn<(border: ResourceBorder) => void>();
  await act(async () => {
    render(<Harness initial={initial} onChange={onChange} />);
    await Promise.resolve();
  });
  const panel = screen.getByRole('dialog', { name: 'Border of Resource Notes' });
  return { onChange, panel };
};

/**
 * The opacity range, found by its label rather than its role: jsdom measures
 * nothing, so Base UI keeps the thumb `visibility: hidden` and out of the
 * accessibility tree here, as `SpaceCanvas.test.tsx` explains for the zoom slider.
 */
const opacity = (panel: HTMLElement) => within(panel).getByLabelText('Opacity');

describe('the Resource border menu', () => {
  it('opens on today’s border: medium, solid and fully opaque', async () => {
    const { panel } = await mount();
    const width = within(panel).getByRole('group', { name: 'Width' });
    expect(within(width).getByRole('button', { name: 'Medium' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const style = within(panel).getByRole('group', { name: 'Style' });
    expect(within(style).getByRole('button', { name: 'Solid' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(opacity(panel)).toHaveAttribute('aria-valuetext', '100%');
  });

  it('keeps the panel open while width and style change', async () => {
    const { panel, onChange } = await mount();
    act(() => {
      fireEvent.click(within(panel).getByRole('button', { name: 'Thick' }));
    });
    act(() => {
      fireEvent.click(within(panel).getByRole('button', { name: 'Dashed' }));
    });
    expect(onChange).toHaveBeenLastCalledWith({ width: 'thick', style: 'dashed', opacity: 100 });
    expect(screen.getByRole('dialog', { name: 'Border of Resource Notes' })).toBeVisible();
  });

  it('keeps the current width when it is pressed again', async () => {
    const { panel, onChange } = await mount();
    act(() => {
      fireEvent.click(within(panel).getByRole('button', { name: 'Medium' }));
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('steps opacity by a quarter from the keyboard', async () => {
    const { panel, onChange } = await mount();
    const slider = opacity(panel);
    act(() => {
      fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_RESOURCE_BORDER, opacity: 75 });
  });

  it('disables style and opacity with no border, keeping their values', async () => {
    const { panel, onChange } = await mount({ width: 'none', style: 'dotted', opacity: 50 });
    expect(within(panel).getByRole('button', { name: 'Dotted' })).toBeDisabled();
    expect(opacity(panel)).toBeDisabled();
    act(() => {
      fireEvent.click(within(panel).getByRole('button', { name: 'Thin' }));
    });
    expect(onChange).toHaveBeenLastCalledWith({ width: 'thin', style: 'dotted', opacity: 50 });
    expect(within(panel).getByRole('button', { name: 'Dotted' })).toBeEnabled();
  });
});

describe('clampResourceBorderOpacity', () => {
  it.each([
    [-10, 0],
    [12, 0],
    [13, 25],
    [62, 50],
    [63, 75],
    [140, 100],
  ])('holds %d to %d', (value, expected) => {
    expect(clampResourceBorderOpacity(value)).toBe(expected);
  });
});
