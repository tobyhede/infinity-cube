import type { CSSProperties } from 'react';
import { resourceBorderSchema } from '@project/core';
import type {
  ResourceBorder,
  ResourceBorderOpacity,
  ResourceBorderStyle,
  ResourceBorderWidth,
} from '@project/core';

export type { ResourceBorder, ResourceBorderOpacity, ResourceBorderStyle, ResourceBorderWidth };

/** The ordinary border at rest. Medium is the theme's `--canvas-resource-border-width`. */
export const DEFAULT_RESOURCE_BORDER: ResourceBorder = {
  shown: true,
  width: 'medium',
  style: 'solid',
  opacity: 100,
};

const resourceBorderDescription = (value: ResourceBorder): string =>
  value.shown ? `${value.width}, ${value.style}, ${value.opacity}%` : 'off';

const borderOption = <T extends ResourceBorderWidth | ResourceBorderStyle>(value: T) => ({
  value,
  label: value.charAt(0).toUpperCase() + value.slice(1),
});

export const RESOURCE_BORDER_WIDTHS = resourceBorderSchema.shape.width.options.map(borderOption);

/**
 * Solid, dashed and dotted only: a shaped Resource's outline is an SVG stroke
 * (`canvas-resource.css`), which draws these three through `stroke-dasharray`
 * and has no `double` or `groove` to match a CSS border's.
 */
export const RESOURCE_BORDER_STYLES = resourceBorderSchema.shape.style.options.map(borderOption);

export const RESOURCE_BORDER_OPACITIES = resourceBorderSchema.shape.opacity.options.map(
  (option) => option.value,
);

/** A menu choice's value is text, so each opacity is offered by its own name. */
export type ResourceBorderOpacityChoice = `${ResourceBorderOpacity}`;

/** The menu choice an opacity is offered as. */
export const resourceBorderOpacityChoice = (
  opacity: ResourceBorderOpacity,
): ResourceBorderOpacityChoice => `${opacity}`;

export const RESOURCE_BORDER_OPACITY_CHOICES = RESOURCE_BORDER_OPACITIES.map((opacity) => ({
  value: resourceBorderOpacityChoice(opacity),
  label: `${opacity}%`,
  opacity,
}));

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

/** Each width's multiple of the theme's border width, which `medium` is. */
const WIDTH_SCALE = { thin: 0.5, medium: 1, thick: 2 } as const satisfies Record<
  ResourceBorderWidth,
  number
>;

/** The settings the first edit takes from the Resource as drawn at rest. */
export const implicitResourceBorder = (showsTarget: boolean, bare: boolean): ResourceBorder => ({
  ...DEFAULT_RESOURCE_BORDER,
  shown: !bare,
  style: showsTarget ? 'dotted' : 'solid',
});

export function borderCommand(readOnly: boolean, change?: (border: ResourceBorder) => void) {
  return readOnly ? undefined : change;
}

export function resourceBorderMenuOptions(
  name: string,
  toggleOnly: boolean,
  value: ResourceBorder,
) {
  return toggleOnly
    ? { label: 'Border', accessibleLabel: 'Border', width: 'w-max', toggle: 'Show border' }
    : {
        label: `Border of Resource ${name}`,
        accessibleLabel: `Border of Resource ${name}: ${resourceBorderDescription(value)}`,
        width: 'w-72',
        toggle: 'Border',
      };
}

export function resourceBorderPaint(border: ResourceBorder | undefined) {
  if (border === undefined) return {};
  const opacity = border.shown ? border.opacity / 100 : 0;
  const paint = {
    '--canvas-resource-border-scale': WIDTH_SCALE[border.width],
    '--canvas-resource-border-opacity': opacity,
  };
  return opacity === 0 ? { ...paint, '--canvas-resource-ring-gap': '0px' } : paint;
}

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
        borderColor: `color-mix(in srgb, var(--canvas-resource-border-drawn, var(--canvas-resource-ink-color)) ${border.opacity}%, var(--canvas-resource-face, var(--canvas-resource-face-rest)))`,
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
export const strokeDash = (
  style: ResourceBorderStyle,
  context: keyof typeof DASHES,
): StrokeDash => ({
  strokeDasharray: DASHES[context][style],
  strokeLinecap: style === 'solid' ? 'butt' : 'round',
});

/** The stroke a width's line sample draws in its 20-unit frame. */
const sampleWidth = (width: ResourceBorderWidth) => 3 * WIDTH_SCALE[width];

const previewOpacity = (opacity: ResourceBorderOpacity) => Math.max(opacity, 15) / 100;

/** The stroke each style's line sample draws, the same for every style. */
const STYLE_SAMPLE_STROKE = 2.5;

/** A line sample's whole stroke: its width, dash and strength. */
export interface LineSampleStroke extends StrokeDash {
  readonly strokeWidth: number;
  readonly strokeOpacity: number;
}

/** A width choice's line sample: solid, at full strength. */
export const widthSampleStroke = (width: ResourceBorderWidth): LineSampleStroke => ({
  strokeWidth: sampleWidth(width),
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
    strokeWidth: sampleWidth(sampled.width),
    strokeOpacity: previewOpacity(sampled.opacity),
    ...strokeDash(sampled.style, 'sample'),
  };
};

/** Off draws a struck-through box. At zero opacity the previews keep a faint stroke. */
export const resourceBorderGlyphStroke = (border: ResourceBorder): LineSampleStroke | null =>
  !border.shown
    ? null
    : {
        strokeWidth: 2 * WIDTH_SCALE[border.width],
        strokeOpacity: previewOpacity(border.opacity),
        ...strokeDash(border.style, 'glyph'),
      };
