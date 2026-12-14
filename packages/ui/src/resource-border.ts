import type { CSSProperties } from 'react';

/**
 * A Resource's border: how wide, how drawn and how strong, and the decisions
 * `ResourceBorderMenu` applies (ADR 0184).
 *
 * Staged for review (`Review/Resource Border`): no Resource stores a border
 * yet, so these types live beside the control that chooses one. Storing it is
 * a decision for an ADR, which would move them to `@project/core` as
 * `GraphHeadShape` is.
 */
export type ResourceBorderWidth = 'thin' | 'medium' | 'thick';
export type ResourceBorderStyle = 'solid' | 'dashed' | 'dotted';
/** Opacity in percent, in quarter steps. */
export type ResourceBorderOpacity = 0 | 25 | 50 | 75 | 100;

export interface ResourceBorder {
  /** Whether the border is drawn. Turned off, it keeps its width, style and opacity for when it is turned on again. */
  readonly shown: boolean;
  readonly width: ResourceBorderWidth;
  readonly style: ResourceBorderStyle;
  readonly opacity: ResourceBorderOpacity;
}

/** Every Resource's border today: `medium` is the theme's `--canvas-resource-border-width`. */
export const DEFAULT_RESOURCE_BORDER: ResourceBorder = {
  shown: true,
  width: 'medium',
  style: 'solid',
  opacity: 100,
};

export const RESOURCE_BORDER_WIDTHS = [
  { value: 'thin', label: 'Thin' },
  { value: 'medium', label: 'Medium' },
  { value: 'thick', label: 'Thick' },
] as const satisfies readonly { value: ResourceBorderWidth; label: string }[];

/**
 * Solid, dashed and dotted only: a shaped Resource's outline is an SVG stroke
 * (`canvas-resource.css`), which draws these three through `stroke-dasharray`
 * and has no `double` or `groove` to match a CSS border's.
 */
export const RESOURCE_BORDER_STYLES = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
] as const satisfies readonly { value: ResourceBorderStyle; label: string }[];

export const RESOURCE_BORDER_OPACITIES = [
  0, 25, 50, 75, 100,
] as const satisfies readonly ResourceBorderOpacity[];

/** A menu choice's value is text, so each opacity is offered by its own name. */
export type ResourceBorderOpacityChoice = `${ResourceBorderOpacity}`;

export const RESOURCE_BORDER_OPACITY_CHOICES = [
  { value: '0', label: '0%', opacity: 0 },
  { value: '25', label: '25%', opacity: 25 },
  { value: '50', label: '50%', opacity: 50 },
  { value: '75', label: '75%', opacity: 75 },
  { value: '100', label: '100%', opacity: 100 },
] as const satisfies readonly {
  value: ResourceBorderOpacityChoice;
  label: string;
  opacity: ResourceBorderOpacity;
}[];

/** The menu choice an opacity is offered as. */
export const resourceBorderOpacityChoice = (
  opacity: ResourceBorderOpacity,
): ResourceBorderOpacityChoice => `${opacity}`;

/** The border turned on or off, keeping its other settings. */
export const borderShown = (border: ResourceBorder, shown: boolean): ResourceBorder => ({
  ...border,
  shown,
});

/** The border with one width, style or opacity choice taken. */
export const borderWithWidth = (
  border: ResourceBorder,
  width: ResourceBorderWidth,
): ResourceBorder => ({ ...border, width });

export const borderWithStyle = (
  border: ResourceBorder,
  style: ResourceBorderStyle,
): ResourceBorder => ({ ...border, style });

export const borderWithOpacity = (
  border: ResourceBorder,
  choice: ResourceBorderOpacityChoice,
): ResourceBorder => ({
  ...border,
  opacity:
    RESOURCE_BORDER_OPACITY_CHOICES.find((entry) => entry.value === choice)?.opacity ??
    border.opacity,
});

/** Width, style and opacity have nothing to draw while the border is off. */
export const resourceBorderAdjustable = (border: ResourceBorder): boolean => border.shown;

/** Each width's multiple of the theme's border width, which `medium` is. */
const WIDTH_SCALE = { thin: 0.5, medium: 1, thick: 2 } as const satisfies Record<
  ResourceBorderWidth,
  number
>;

/**
 * A border as CSS on a Resource's box, in the Resource's border colour (the
 * theme's ink outside one) faded by its opacity. A border turned off draws
 * nothing, whatever its other settings.
 */
export const resourceBorderCss = (border: ResourceBorder): CSSProperties =>
  !border.shown
    ? { borderStyle: 'none' }
    : {
        borderWidth: `calc(var(--canvas-resource-border-width) * ${WIDTH_SCALE[border.width]})`,
        borderStyle: border.style,
        borderColor: `color-mix(in srgb, var(--canvas-resource-border, var(--canvas-resource-ink-color)) ${border.opacity}%, transparent)`,
      };

/** How an SVG stroke draws a border style: dots are round caps on a zero-length dash. */
export interface StrokeDash {
  readonly strokeDasharray: string | undefined;
  readonly strokeLinecap: 'butt' | 'round';
}

const DASHES = {
  sample: { solid: undefined, dashed: '4.5 3', dotted: '0.01 4' },
  glyph: { solid: undefined, dashed: '3.5 2.5', dotted: '0.01 3' },
} as const;

/** A style's dash, in a menu swatch's 20-unit line sample or the trigger's 24-unit glyph. */
export const strokeDash = (style: ResourceBorderStyle, scale: keyof typeof DASHES): StrokeDash => ({
  strokeDasharray: DASHES[scale][style],
  strokeLinecap: style === 'solid' ? 'butt' : 'round',
});

/** The stroke a width's line sample draws in its 20-unit frame. */
const WIDTH_SAMPLE_STROKE = { thin: 1.5, medium: 3, thick: 5.5 } as const;

/** The stroke each style's line sample draws, the same for every style. */
const STYLE_SAMPLE_STROKE = 2.5;

/** A line sample's whole stroke: its width, dash and strength. */
export interface LineSampleStroke extends StrokeDash {
  readonly strokeWidth: number;
  readonly strokeOpacity: number;
}

/** A width choice's line sample: solid, at full strength. */
export const widthSampleStroke = (width: ResourceBorderWidth): LineSampleStroke => ({
  strokeWidth: WIDTH_SAMPLE_STROKE[width],
  strokeOpacity: 1,
  ...strokeDash('solid', 'sample'),
});

/** A style choice's line sample, at one width and full strength. */
export const styleSampleStroke = (style: ResourceBorderStyle): LineSampleStroke => ({
  strokeWidth: STYLE_SAMPLE_STROKE,
  strokeOpacity: 1,
  ...strokeDash(style, 'sample'),
});

/**
 * An opacity choice's line sample: the border's own width and style at that
 * strength, so the row previews the border it would draw.
 */
export const opacitySampleStroke = (
  border: ResourceBorder,
  choice: ResourceBorderOpacityChoice,
): LineSampleStroke => {
  const sampled = borderWithOpacity(border, choice);
  return {
    strokeWidth: WIDTH_SAMPLE_STROKE[sampled.width],
    strokeOpacity: sampled.opacity / 100,
    ...strokeDash(sampled.style, 'sample'),
  };
};

/** The trigger glyph's stroke, or `null` for a border turned off, which draws a struck-through box instead. */
export interface ResourceBorderGlyphStroke extends StrokeDash {
  readonly strokeWidth: number;
  readonly strokeOpacity: number;
}

const GLYPH_STROKE = { thin: 1.25, medium: 2, thick: 3.25 } as const;

/**
 * The trigger glyph's stroke. A border at 0% still draws faintly, so the rail
 * never shows an empty button.
 */
export const resourceBorderGlyphStroke = (
  border: ResourceBorder,
): ResourceBorderGlyphStroke | null =>
  !border.shown
    ? null
    : {
        strokeWidth: GLYPH_STROKE[border.width],
        strokeOpacity: Math.max(border.opacity, 15) / 100,
        ...strokeDash(border.style, 'glyph'),
      };
