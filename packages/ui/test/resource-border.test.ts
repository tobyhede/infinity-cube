import { describe, expect, it } from 'vitest';
import {
  borderWithOpacity,
  borderWithStyle,
  borderWithWidth,
  DEFAULT_RESOURCE_BORDER,
  resourceBorderCss,
  resourceBorderGlyphStroke,
  resourceBorderOpacityChoice,
  opacitySampleStroke,
  resourceBorderStyleable,
  styleSampleStroke,
  widthSampleStroke,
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
    expect(resourceBorderGlyphStroke(none)).toBeNull();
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
    expect(
      resourceBorderGlyphStroke({ ...DEFAULT_RESOURCE_BORDER, style: 'dotted' }),
    ).toMatchObject({ strokeDasharray: '0.01 3', strokeLinecap: 'round' });
  });
});

describe('a menu swatch', () => {
  it('draws each width solid and each style at one width, both at full strength', () => {
    expect(widthSampleStroke('thick')).toEqual({
      strokeWidth: 5.5,
      strokeOpacity: 1,
      strokeDasharray: undefined,
      strokeLinecap: 'butt',
    });
    expect(styleSampleStroke('dashed')).toEqual({
      strokeWidth: 2.5,
      strokeOpacity: 1,
      strokeDasharray: '4.5 3',
      strokeLinecap: 'round',
    });
  });

  it('previews each opacity in the border’s own width and style', () => {
    expect(opacitySampleStroke({ width: 'thin', style: 'dotted', opacity: 100 }, '25')).toEqual({
      strokeWidth: 1.5,
      strokeOpacity: 0.25,
      strokeDasharray: '0.01 4',
      strokeLinecap: 'round',
    });
    expect(opacitySampleStroke(DEFAULT_RESOURCE_BORDER, '0').strokeOpacity).toBe(0);
  });

  it('draws the medium width while there is no border to preview', () => {
    expect(
      opacitySampleStroke({ ...DEFAULT_RESOURCE_BORDER, width: 'none' }, '50').strokeWidth,
    ).toBe(3);
  });
});
