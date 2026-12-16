import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TooltipProvider } from '@project/ui';
import { stubResizeObserver } from './resize-observer';

it('draws the border command in the kind group, records Copy locally and restores the catalogue theme', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined }));
  stubResizeObserver();
  try {
    const { Default, default: stories } = await import('../stories/review/resource-border.stories');
    const [decorate] = stories.decorators;
    if (!decorate) throw new Error('Missing story decorator');
    const Preview = () => {
      return decorate(Default);
    };
    const view = render(
      <TooltipProvider>
        <Preview />
      </TooltipProvider>,
    );
    const trigger = screen.getByRole('button', { name: /^Border of Resource/ });
    expect(trigger.closest('[role="group"]')?.getAttribute('aria-label')).toBe(
      'Markdown Resource commands',
    );
    fireEvent.click(trigger);
    const menu = await screen.findByRole('menu');
    expect(menu.closest('[data-theme]')?.getAttribute('data-theme')).toBe('light');
    fireEvent.keyDown(menu, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Resource Resource 1' }));
    expect(screen.queryByText('Nothing copied.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy link to Resource in Map' }));
    expect(await screen.findByText(/^Copied \//)).toBeTruthy();
    view.unmount();
    expect(document.documentElement.dataset['theme']).toBe('dark');
  } finally {
    vi.unstubAllGlobals();
  }
});
