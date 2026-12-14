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

/** Style and opacity have nothing to draw while there is no border. */
export const resourceBorderStyleable = (border: ResourceBorder): boolean => border.width !== 'none';

/** Each width's multiple of the theme's border width, which `medium` is. */
const WIDTH_SCALE = { none: 0, thin: 0.5, medium: 1, thick: 2 } as const satisfies Record<
  ResourceBorderWidth,
  number
>;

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

/** How the glyph's box is stroked: its width, dash and strength. */
export interface ResourceBorderGlyphStroke {
  readonly strokeWidth: number;
  readonly strokeOpacity: number;
  readonly strokeDasharray: string | undefined;
  readonly strokeLinecap: 'butt' | 'round';
}

const GLYPH_STROKE = { thin: 1.25, medium: 2, thick: 3.25 } as const;
const GLYPH_DASH = { solid: undefined, dashed: '3.5 2.5', dotted: '0.01 3' } as const;

/**
 * Where a glyph is drawn: on the rail's trigger, which never draws an empty
 * button and so shows a 0% border faintly, or as a menu swatch, which previews
 * the border exactly.
 */
export type ResourceBorderGlyphUse = 'trigger' | 'swatch';

const TRIGGER_FLOOR = 15;

/**
 * The glyph's stroke, or `null` for no border, which draws a no-entry mark
 * instead. Dots are round caps on a zero-length dash.
 */
export const resourceBorderGlyphStroke = (
  border: ResourceBorder,
  use: ResourceBorderGlyphUse,
): ResourceBorderGlyphStroke | null =>
  border.width === 'none'
    ? null
    : {
        strokeWidth: GLYPH_STROKE[border.width],
        strokeOpacity:
          (use === 'trigger' ? Math.max(border.opacity, TRIGGER_FLOOR) : border.opacity) / 100,
        strokeDasharray: GLYPH_DASH[border.style],
        strokeLinecap: border.style === 'solid' ? 'butt' : 'round',
      };
