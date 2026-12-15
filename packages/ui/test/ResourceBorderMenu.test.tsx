import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ResourceBorderMenu } from '../src/ResourceBorderMenu';
import { DEFAULT_RESOURCE_BORDER, type ResourceBorder } from '../src/resource-border';
import { Toolbar } from '../src/components/toolbar';
import { TooltipProvider } from '../src/components/tooltip';

beforeAll(() => {
  vi.stubGlobal('PointerEvent', MouseEvent);
  const methods = ['hasPointerCapture', 'setPointerCapture', 'releasePointerCapture'] as const;
  const originals = methods.map((name) => ({
    name,
    descriptor: Object.getOwnPropertyDescriptor(HTMLElement.prototype, name),
  }));
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
  return () => {
    for (const { name, descriptor } of originals) {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor);
      else Reflect.deleteProperty(HTMLElement.prototype, name);
    }
    vi.unstubAllGlobals();
  };
});

function Harness({
  initial,
  onChange,
}: {
  readonly initial: ResourceBorder;
  readonly onChange: (border: ResourceBorder) => void;
}) {
  const [border, setBorder] = useState(initial);
  return (
    <TooltipProvider>
      <Toolbar aria-label="Resource Notes">
        <ResourceBorderMenu
          name="Notes"
          value={border}
          onValueChange={(next) => {
            setBorder(next);
            onChange(next);
          }}
        />
      </Toolbar>
    </TooltipProvider>
  );
}

const mount = (initial: ResourceBorder = DEFAULT_RESOURCE_BORDER) => {
  const onChange = vi.fn<(border: ResourceBorder) => void>();
  render(<Harness initial={initial} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Border of Resource Notes' }));
  return { onChange };
};

const group = (name: string) => screen.getByRole('group', { name });

const checkedNames = (choices: HTMLElement) =>
  within(choices)
    .getAllByRole('menuitemradio')
    .filter((item) => item.getAttribute('aria-checked') === 'true')
    .map((item) => item.textContent);

const unavailable = (choices: HTMLElement) =>
  within(choices)
    .getAllByRole('menuitemradio')
    .every((item) => item.getAttribute('aria-disabled') === 'true');

describe('the Resource border menu', () => {
  it('marks a transparent sample with a slash and keeps the other samples clear', () => {
    mount();
    for (const name of ['0%', '25%']) {
      const sample = screen.getByRole('menuitemradio', { name }).querySelector('svg line');
      expect(sample?.parentElement?.querySelectorAll('path')).toHaveLength(name === '0%' ? 1 : 0);
    }
  });

  it('keeps the rail icon fixed when the border changes or is hidden', () => {
    mount();
    const trigger = screen.getByRole('button', { name: 'Border of Resource Notes' });
    const expectSquare = () => {
      expect(trigger.querySelector('svg')).toHaveAttribute('width', '14');
      expect(trigger.querySelector('svg rect')).toBeInTheDocument();
    };
    expectSquare();
    for (const name of ['Thick', 'Dotted', '0%']) {
      fireEvent.click(screen.getByRole('menuitemradio', { name }));
      expectSquare();
    }
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Show border' }));
    expectSquare();
  });

  it('shows Show border, then Width, Style and Opacity at once, in that order', () => {
    mount();
    expect(screen.getByRole('menuitemcheckbox', { name: 'Show border' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getAllByRole('group').map((choices) => choices.firstChild?.textContent)).toEqual([
      'Width',
      'Style',
      'Opacity',
    ]);
  });

  it.each([
    ['Width', ['Thin', 'Medium', 'Thick'], 'Medium'],
    ['Style', ['Solid', 'Dashed', 'Dotted'], 'Solid'],
    ['Opacity', ['0%', '25%', '50%', '75%', '100%'], '100%'],
  ])('offers every %s choice, the current one checked', (name, names, current) => {
    mount();
    const choices = group(name);
    expect(
      within(choices)
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent),
    ).toEqual(names);
    expect(checkedNames(choices)).toEqual([current]);
  });

  it('commits each choice and stays open for the next', () => {
    const { onChange } = mount();
    fireEvent.click(within(group('Width')).getByRole('menuitemradio', { name: 'Thick' }));
    fireEvent.click(within(group('Style')).getByRole('menuitemradio', { name: 'Dashed' }));
    fireEvent.click(within(group('Opacity')).getByRole('menuitemradio', { name: '50%' }));
    expect(onChange).toHaveBeenLastCalledWith({
      shown: true,
      width: 'thick',
      style: 'dashed',
      opacity: 50,
    });
    expect(
      screen.getByRole('button', {
        name: 'Border of Resource Notes',
        description: 'thick, dashed, 50%',
      }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(checkedNames(group('Opacity'))).toEqual(['50%']);
  });

  it('closes on Escape, choosing nothing', async () => {
    const { onChange } = mount();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('turns the border off and on, keeping the menu open and every setting', () => {
    const { onChange } = mount({ shown: true, width: 'thin', style: 'dotted', opacity: 50 });
    const border = screen.getByRole('menuitemcheckbox', { name: 'Show border' });
    fireEvent.click(border);
    expect(onChange).toHaveBeenLastCalledWith({
      shown: false,
      width: 'thin',
      style: 'dotted',
      opacity: 50,
    });
    expect(
      screen.getByRole('button', { name: 'Border of Resource Notes', description: 'off' }),
    ).toBeInTheDocument();
    expect(border).toHaveAttribute('aria-checked', 'false');
    expect(['Width', 'Style', 'Opacity'].map((name) => unavailable(group(name)))).toEqual([
      true,
      true,
      true,
    ]);
    expect(checkedNames(group('Width'))).toEqual(['Thin']);
    fireEvent.click(border);
    expect(onChange).toHaveBeenLastCalledWith({
      shown: true,
      width: 'thin',
      style: 'dotted',
      opacity: 50,
    });
    expect(unavailable(group('Width'))).toBe(false);
  });
});
