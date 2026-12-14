import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ResourceBorderMenu } from '../src/ResourceBorderMenu';
import { DEFAULT_RESOURCE_BORDER, type ResourceBorder } from '../src/resource-border';
import { Toolbar } from '../src/components/toolbar';
import { TooltipProvider } from '../src/components/tooltip';

beforeAll(() => {
  vi.stubGlobal('PointerEvent', MouseEvent);
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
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

/** Open one of the border menu's submenus and answer the choice group it discloses. */
const openChoices = async (trigger: string, group: string) => {
  fireEvent.click(screen.getByRole('menuitem', { name: trigger }));
  return screen.findByRole('group', { name: group });
};

const checkedNames = (group: HTMLElement) =>
  within(group)
    .getAllByRole('menuitemradio')
    .filter((item) => item.getAttribute('aria-checked') === 'true')
    .map((item) => item.getAttribute('aria-label'));

const unavailable = (name: string) =>
  screen.getByRole('menuitem', { name }).getAttribute('aria-disabled') === 'true';

describe('the Resource border menu', () => {
  it('offers Width…, Style… and Opacity…, in that order', () => {
    mount();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Width…',
      'Style…',
      'Opacity…',
    ]);
  });

  it.each([
    ['Width…', 'Border width', ['No border', 'Thin', 'Medium', 'Thick'], 'Medium'],
    ['Style…', 'Border style', ['Solid', 'Dashed', 'Dotted'], 'Solid'],
    ['Opacity…', 'Border opacity', ['0%', '25%', '50%', '75%', '100%'], '100%'],
  ])('offers every %s choice, the current one checked', async (trigger, group, names, current) => {
    mount();
    const choices = await openChoices(trigger, group);
    expect(
      within(choices)
        .getAllByRole('menuitemradio')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual(names);
    expect(checkedNames(choices)).toEqual([current]);
  });

  it('commits a choice and closes the menu', async () => {
    const { onChange } = mount();
    const choices = await openChoices('Opacity…', 'Border opacity');
    fireEvent.click(within(choices).getByRole('menuitemradio', { name: '50%' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_RESOURCE_BORDER, opacity: 50 });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('keeps the other settings when one changes', async () => {
    const { onChange } = mount({ width: 'thick', style: 'dotted', opacity: 25 });
    const choices = await openChoices('Style…', 'Border style');
    fireEvent.click(within(choices).getByRole('menuitemradio', { name: 'Dashed' }));
    expect(onChange).toHaveBeenLastCalledWith({ width: 'thick', style: 'dashed', opacity: 25 });
  });

  it('draws Style… and Opacity… unavailable with no border, and keeps their values', async () => {
    const { onChange } = mount({ width: 'none', style: 'dotted', opacity: 50 });
    expect(unavailable('Width…')).toBe(false);
    expect(unavailable('Style…')).toBe(true);
    expect(unavailable('Opacity…')).toBe(true);
    const choices = await openChoices('Width…', 'Border width');
    fireEvent.click(within(choices).getByRole('menuitemradio', { name: 'Thin' }));
    expect(onChange).toHaveBeenLastCalledWith({ width: 'thin', style: 'dotted', opacity: 50 });
  });
});
