import { describe, expect, it } from 'vitest';
import {
  borderWithOpacity,
  borderWithStyle,
  borderWithWidth,
  DEFAULT_RESOURCE_BORDER,
  resourceBorderCss,
  resourceBorderGlyphStroke,
  resourceBorderOpacityChoice,
  resourceBorderStyleable,
} from '../src/resource-border';

describe('a border change', () => {
  it('takes one choice and keeps the other two settings', () => {
    const border = { width: 'thick', style: 'dotted', opacity: 25 } as const;
    expect(borderWithWidth(border, 'thin')).toEqual({ ...border, width: 'thin' });
    expect(borderWithStyle(border, 'dashed')).toEqual({ ...border, style: 'dashed' });
    expect(borderWithOpacity(border, '75')).toEqual({ ...border, opacity: 75 });
  });

  it('offers each opacity as the choice it is named by', () => {
    expect(resourceBorderOpacityChoice(50)).toBe('50');
    expect(borderWithOpacity(DEFAULT_RESOURCE_BORDER, resourceBorderOpacityChoice(0)).opacity).toBe(
      0,
    );
  });

  it('has a style and opacity to choose only while there is a border', () => {
    expect(resourceBorderStyleable(DEFAULT_RESOURCE_BORDER)).toBe(true);
    expect(resourceBorderStyleable({ ...DEFAULT_RESOURCE_BORDER, width: 'none' })).toBe(false);
  });
});

describe('a drawn border', () => {
  it('draws no border at all with no width, whatever its style', () => {
    const none = { width: 'none', style: 'dashed', opacity: 50 } as const;
    expect(resourceBorderCss(none)).toEqual({ borderStyle: 'none' });
    expect(resourceBorderGlyphStroke(none, 'swatch')).toBeNull();
  });

  it('scales the theme border width and fades its colour', () => {
    expect(resourceBorderCss({ width: 'thick', style: 'dotted', opacity: 25 })).toEqual({
      borderWidth: 'calc(var(--canvas-resource-border-width) * 2)',
      borderStyle: 'dotted',
      borderColor:
        'color-mix(in srgb, var(--canvas-resource-border, var(--canvas-resource-ink-color)) 25%, transparent)',
    });
  });

  it('previews each opacity exactly in a swatch, and keeps a 0% border faint on the trigger', () => {
    const clear = { ...DEFAULT_RESOURCE_BORDER, opacity: 0 } as const;
    expect(resourceBorderGlyphStroke(clear, 'swatch')?.strokeOpacity).toBe(0);
    expect(resourceBorderGlyphStroke(clear, 'trigger')?.strokeOpacity).toBe(0.15);
    expect(
      resourceBorderGlyphStroke({ ...DEFAULT_RESOURCE_BORDER, opacity: 50 }, 'swatch')
        ?.strokeOpacity,
    ).toBe(0.5);
  });

  it('draws each style’s dash in the glyph', () => {
    expect(
      resourceBorderGlyphStroke({ ...DEFAULT_RESOURCE_BORDER, style: 'dotted' }, 'swatch'),
    ).toMatchObject({ strokeDasharray: '0.01 3', strokeLinecap: 'round' });
    expect(resourceBorderGlyphStroke(DEFAULT_RESOURCE_BORDER, 'swatch')).toMatchObject({
      strokeDasharray: undefined,
      strokeLinecap: 'butt',
    });
  });
});
