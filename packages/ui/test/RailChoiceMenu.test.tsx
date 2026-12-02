import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RailChoiceMenu } from '../src/RailChoiceMenu';
import { Toolbar } from '../src/components/toolbar';

describe('a plugin’s choice command on the Toolbar', () => {
  it('shows its name without the Resource it names as its tooltip (UI-112)', async () => {
    render(
      <Toolbar aria-label="Resource Notes">
        <RailChoiceMenu
          name="Notes"
          command={{
            kind: 'choice',
            id: 'shape',
            label: 'Shape of Resource Notes',
            choices: [{ id: 'pill', label: 'Pill', icon: null }],
            chosen: 'pill',
            choose: vi.fn(),
          }}
        />
      </Toolbar>,
    );

    const trigger = screen.getByRole('button', { name: 'Shape of Resource Notes: Pill' });
    act(() => {
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseMove(trigger);
    });
    const tooltip = await screen.findByText(
      'Shape',
      { selector: '[data-slot="tooltip-content"]' },
      { timeout: 2000 },
    );
    expect(tooltip).toBeVisible();
  });
});
