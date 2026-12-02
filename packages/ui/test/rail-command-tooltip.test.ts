import { describe, expect, it } from 'vitest';
import { railCommandTooltip } from '../src/rail-command-tooltip';

describe('a Toolbar command’s tooltip', () => {
  it.each([
    ['Open Resource Notes', 'Open'],
    ['Close Resource Notes', 'Close'],
    ['Edit Resource Notes', 'Edit'],
    ['Save Resource Notes', 'Save'],
    ['Cancel editing Resource Notes', 'Cancel editing'],
    ['Done editing Resource Notes', 'Done editing'],
    ['Replace image of Resource Notes', 'Replace image'],
    ['Rename Resource Notes', 'Rename'],
  ])('is %s without the Resource it names: %s', (label, tooltip) => {
    expect(railCommandTooltip(label, 'Notes')).toBe(tooltip);
    expect(label).toContain(tooltip);
  });

  it('is the whole name when the name does not end with the Resource', () => {
    expect(railCommandTooltip('Shape', 'Notes')).toBe('Shape');
  });

  it('keeps a Resource name that itself ends in “of”', () => {
    expect(railCommandTooltip('Open Resource Lord of', 'Lord of')).toBe('Open');
  });
});
