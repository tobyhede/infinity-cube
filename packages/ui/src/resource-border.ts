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
export type ResourceBorderWidth = 'none' | 'thin' | 'medium' | 'thick';
export type ResourceBorderStyle = 'solid' | 'dashed' | 'dotted';
/** Opacity in percent, in quarter steps. */
export type ResourceBorderOpacity = 0 | 25 | 50 | 75 | 100;

export interface ResourceBorder {
  readonly width: ResourceBorderWidth;
  readonly style: ResourceBorderStyle;
  readonly opacity: ResourceBorderOpacity;
}

/** Every Resource's border today: `medium` is the theme's `--canvas-resource-border-width`. */
export const DEFAULT_RESOURCE_BORDER: ResourceBorder = {
  width: 'medium',
  style: 'solid',
  opacity: 100,
};

export const RESOURCE_BORDER_WIDTHS = [
  { value: 'none', label: 'No border' },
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

/** Each width's multiple of the theme's border width, which `medium` is. */
const WIDTH_SCALE = { none: 0, thin: 0.5, medium: 1, thick: 2 } as const satisfies Record<
  ResourceBorderWidth,
  number
>;

/** What the panel names the current width. */
export const resourceBorderWidthLabel = (width: ResourceBorderWidth): string =>
  RESOURCE_BORDER_WIDTHS.find((entry) => entry.value === width)?.label ?? width;

/** What the panel names the current style. */
export const resourceBorderStyleLabel = (style: ResourceBorderStyle): string =>
  RESOURCE_BORDER_STYLES.find((entry) => entry.value === style)?.label ?? style;

/** What the panel and the slider's thumb say an opacity is. */
export const resourceBorderOpacityLabel = (opacity: number): string => `${opacity}%`;

/** The nearest quarter step to a slider's value, held within 0–100. */
export const clampResourceBorderOpacity = (value: number): ResourceBorderOpacity => {
  const step = Math.round(Math.min(100, Math.max(0, value)) / 25);
  return RESOURCE_BORDER_OPACITIES[step] ?? 100;
};

/**
 * A border as CSS on a Resource's box, in the Resource's border colour (the
 * theme's ink outside one) faded by its opacity. `none` draws no border at
 * all, whatever its style and opacity.
 */
export const resourceBorderCss = (border: ResourceBorder): CSSProperties =>
  border.width === 'none'
    ? { borderStyle: 'none' }
    : {
        borderWidth: `calc(var(--canvas-resource-border-width) * ${WIDTH_SCALE[border.width]})`,
        borderStyle: border.style,
        borderColor: `color-mix(in srgb, var(--canvas-resource-border, var(--canvas-resource-ink-color)) ${border.opacity}%, transparent)`,
      };

/** How an SVG stroke draws a border style at the scale of a glyph. */
export interface StrokeDash {
  readonly strokeDasharray: string | undefined;
  readonly strokeLinecap: 'butt' | 'round';
}

const DASHES = {
  sample: { solid: undefined, dashed: '4.5 3', dotted: '0.01 4' },
  glyph: { solid: undefined, dashed: '3.5 2.5', dotted: '0.01 3' },
} as const;

/** A style's dash, in a 20-unit sample or a 24-unit glyph: dots are round caps on a zero-length dash. */
export const strokeDash = (style: ResourceBorderStyle, scale: keyof typeof DASHES): StrokeDash => ({
  strokeDasharray: DASHES[scale][style],
  strokeLinecap: style === 'solid' ? 'butt' : 'round',
});

/** The stroke a width's sample line draws in its 20-unit frame. */
export const WIDTH_SAMPLE_STROKE = { thin: 1.5, medium: 3, thick: 5.5 } as const;

/** The trigger glyph's stroke, or `null` for no border, which draws a no-entry mark instead. */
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
  border.width === 'none'
    ? null
    : {
        strokeWidth: GLYPH_STROKE[border.width],
        strokeOpacity: Math.max(border.opacity, 15) / 100,
        ...strokeDash(border.style, 'glyph'),
      };

/**
 * The border after a width group press. A single-select group hands back
 * nothing when the current width is pressed again, which keeps it.
 */
export const borderWithWidth = (
  border: ResourceBorder,
  [width]: readonly ResourceBorderWidth[],
): ResourceBorder | undefined => (width === undefined ? undefined : { ...border, width });

/** The border after a style group press; pressing the current style again keeps it. */
export const borderWithStyle = (
  border: ResourceBorder,
  [style]: readonly ResourceBorderStyle[],
): ResourceBorder | undefined => (style === undefined ? undefined : { ...border, style });

/** The border after the opacity slider moves, or nothing while it rests on the same step. */
export const borderWithOpacity = (
  border: ResourceBorder,
  value: number,
): ResourceBorder | undefined => {
  const opacity = clampResourceBorderOpacity(value);
  return opacity === border.opacity ? undefined : { ...border, opacity };
};

/** Hand a changed border on; an unchanged one is not a change. */
export const offerResourceBorder = (
  next: ResourceBorder | undefined,
  apply: (border: ResourceBorder) => void,
): void => {
  if (next !== undefined) apply(next);
};
