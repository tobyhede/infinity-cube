import { describe, expect, it, vi } from 'vitest';
import {
  borderWithOpacity,
  borderWithStyle,
  borderWithWidth,
  clampResourceBorderOpacity,
  DEFAULT_RESOURCE_BORDER,
  offerResourceBorder,
  resourceBorderCss,
  resourceBorderGlyphStroke,
  resourceBorderOpacityLabel,
  resourceBorderStyleLabel,
  resourceBorderWidthLabel,
} from '../src/resource-border';

describe('what the panel names a border', () => {
  it('names each field’s current choice', () => {
    expect(resourceBorderWidthLabel('none')).toBe('No border');
    expect(resourceBorderStyleLabel('dashed')).toBe('Dashed');
    expect(resourceBorderOpacityLabel(75)).toBe('75%');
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

describe('a border change', () => {
  it('takes the pressed width and keeps the current one when nothing is pressed', () => {
    expect(borderWithWidth(DEFAULT_RESOURCE_BORDER, ['thick'])).toEqual({
      ...DEFAULT_RESOURCE_BORDER,
      width: 'thick',
    });
    expect(borderWithWidth(DEFAULT_RESOURCE_BORDER, [])).toBeUndefined();
  });

  it('takes the pressed style and keeps the current one when nothing is pressed', () => {
    expect(borderWithStyle(DEFAULT_RESOURCE_BORDER, ['dotted'])?.style).toBe('dotted');
    expect(borderWithStyle(DEFAULT_RESOURCE_BORDER, [])).toBeUndefined();
  });

  it('moves opacity only when the slider reaches another step', () => {
    expect(borderWithOpacity(DEFAULT_RESOURCE_BORDER, 70)?.opacity).toBe(75);
    expect(borderWithOpacity(DEFAULT_RESOURCE_BORDER, 95)).toBeUndefined();
  });

  it('hands on a changed border and nothing for an unchanged one', () => {
    const apply = vi.fn();
    offerResourceBorder(undefined, apply);
    expect(apply).not.toHaveBeenCalled();
    offerResourceBorder(DEFAULT_RESOURCE_BORDER, apply);
    expect(apply).toHaveBeenCalledWith(DEFAULT_RESOURCE_BORDER);
  });
});

describe('a drawn border', () => {
  it('draws no border at all with no width, whatever its style', () => {
    expect(resourceBorderCss({ width: 'none', style: 'dashed', opacity: 50 })).toEqual({
      borderStyle: 'none',
    });
    expect(resourceBorderGlyphStroke({ width: 'none', style: 'dashed', opacity: 50 })).toBeNull();
  });

  it('scales the theme border width and fades its colour', () => {
    expect(resourceBorderCss({ width: 'thick', style: 'dotted', opacity: 25 })).toEqual({
      borderWidth: 'calc(var(--canvas-resource-border-width) * 2)',
      borderStyle: 'dotted',
      borderColor:
        'color-mix(in srgb, var(--canvas-resource-border, var(--canvas-resource-ink-color)) 25%, transparent)',
    });
  });

  it('keeps a 0% border faintly visible on the trigger glyph', () => {
    expect(
      resourceBorderGlyphStroke({ ...DEFAULT_RESOURCE_BORDER, opacity: 0 })?.strokeOpacity,
    ).toBe(0.15);
  });
});
