import { useId, type CSSProperties } from 'react';
import { Ban } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './Popover';
import { Slider } from './components/slider';
import { ToggleGroup, ToggleGroupItem } from './components/toggle-group';
import { ToolbarButton } from './components/toolbar';
import { Tooltip, TooltipContent, TooltipTrigger } from './components/tooltip';
import { railCommandTooltip } from './rail-command-tooltip';

/**
 * A Resource's border: how wide, how drawn and how strong.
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

/** The nearest quarter step to a slider's value, held within 0–100. */
export const clampResourceBorderOpacity = (value: number): ResourceBorderOpacity => {
  const step = Math.round(Math.min(100, Math.max(0, value)) / 25);
  return RESOURCE_BORDER_OPACITIES[step] ?? 100;
};

/**
 * A border as CSS on a Resource's box, in the theme's border colour faded by
 * its opacity. `none` draws no border at all, whatever its style and opacity.
 */
export const resourceBorderCss = (border: ResourceBorder): CSSProperties =>
  border.width === 'none'
    ? { borderStyle: 'none' }
    : {
        borderWidth: `calc(var(--canvas-resource-border-width) * ${WIDTH_SCALE[border.width]})`,
        borderStyle: border.style,
        borderColor: `color-mix(in srgb, var(--canvas-resource-border, var(--canvas-resource-ink-color)) ${border.opacity}%, transparent)`,
      };

/** Line samples are drawn in a 20-unit frame, centred. */
const SAMPLE_FRAME = '0 0 20 20';
const SAMPLE_WIDTH = { thin: 1.5, medium: 3, thick: 5.5 } as const;
const SAMPLE_DASH = { solid: undefined, dashed: '4.5 3', dotted: '0.01 4' } as const;

function LineSample({
  strokeWidth,
  dash,
}: {
  readonly strokeWidth: number;
  readonly dash: string | undefined;
}) {
  return (
    <svg aria-hidden viewBox={SAMPLE_FRAME} className="size-full">
      <line
        x1={3}
        y1={10}
        x2={17}
        y2={10}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        strokeLinecap={dash === undefined ? 'butt' : 'round'}
      />
    </svg>
  );
}

/**
 * The trigger's face: a Resource's box drawn with the border it has, so the
 * rail says what the menu would change before it is opened.
 */
export function ResourceBorderGlyph({ border }: { readonly border: ResourceBorder }) {
  if (border.width === 'none') return <Ban aria-hidden size={16} className="opacity-60" />;
  const stroke = { thin: 1.25, medium: 2, thick: 3.25 }[border.width];
  return (
    <svg aria-hidden data-slot="resource-border-glyph" viewBox="0 0 24 24" className="size-4">
      <rect
        x={4}
        y={4}
        width={16}
        height={16}
        rx={2.5}
        fill="none"
        stroke="currentColor"
        strokeOpacity={Math.max(border.opacity, 15) / 100}
        strokeWidth={stroke}
        strokeDasharray={{ solid: undefined, dashed: '3.5 2.5', dotted: '0.01 3' }[border.style]}
        strokeLinecap={border.style === 'solid' ? 'butt' : 'round'}
      />
    </svg>
  );
}

const WidthItem = ToggleGroupItem<ResourceBorderWidth>;
const StyleItem = ToggleGroupItem<ResourceBorderStyle>;

const sectionLabel = 'text-chrome-xs font-medium text-muted-foreground';
const sampleItem = 'size-8 p-[0.3rem]';

export interface ResourceBorderMenuProps {
  readonly value: ResourceBorder;
  readonly onValueChange: (border: ResourceBorder) => void;
  /** The Resource's name, which the trigger's accessible name ends with and its tooltip leaves out (UI-112). */
  readonly name: string;
  readonly disabled?: boolean;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly defaultOpen?: boolean;
}

/**
 * Choose a Resource's border from its rail: width, style and opacity in one
 * panel, each change drawn on the Resource as it is made.
 *
 * A Popover rather than a Menu, because the panel holds a slider and three
 * settings that are changed together: a Menu item chooses and closes, and a
 * slider is not a menu item. Choosing a width or style keeps the panel open;
 * Escape, a press outside or the trigger closes it, and focus returns to the
 * trigger — Base UI Popover's own dismissal.
 *
 * Width and style are single-select `ToggleGroup`s, each one tab stop with
 * arrow-key roving, as `PaletteColorPicker`'s grid is. Pressing the current
 * choice again keeps it: a border always has a width and a style. Opacity is
 * the shared `Slider`, stepped by 25 so the arrows, Page keys, Home and End and
 * a drag all land on 0, 25, 50, 75 or 100.
 *
 * With no border there is nothing to style, so style and opacity are disabled
 * while the width is `none`. They keep their values, and choosing a width
 * again brings the border back as it was.
 *
 * The trigger is a `ToolbarButton`, so it joins the rail's one roving tab stop
 * (ADR 0073), and carries the click and pointer-down stops and `nokey nodrag
 * nopan` every rail control does; the portalled panel carries `nokey nodrag
 * nopan` itself because it is outside the Resource.
 */
export function ResourceBorderMenu({
  value,
  onValueChange,
  name,
  disabled = false,
  open,
  onOpenChange,
  defaultOpen,
}: ResourceBorderMenuProps) {
  const ids = useId();
  const widthLabel = `${ids}-width`;
  const styleLabel = `${ids}-style`;
  const label = `Border of Resource ${name}`;
  const noBorder = value.width === 'none';
  const widthName =
    RESOURCE_BORDER_WIDTHS.find((entry) => entry.value === value.width)?.label ?? value.width;

  return (
    <Popover open={open} onOpenChange={onOpenChange} defaultOpen={defaultOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              disabled={disabled}
              aria-label={label}
              render={<ToolbarButton />}
              className="nokey nodrag nopan"
              data-slot="resource-border-trigger"
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <ResourceBorderGlyph border={value} />
            </PopoverTrigger>
          }
        />
        <TooltipContent>{railCommandTooltip(label, name)}</TooltipContent>
      </Tooltip>
      <PopoverContent
        side="bottom"
        align="end"
        aria-label={label}
        data-slot="resource-border-panel"
        className="nokey nodrag nopan flex w-[11.5rem] flex-col gap-3 p-3"
      >
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <span id={widthLabel} className={sectionLabel}>
              Width
            </span>
            <span aria-hidden className="text-chrome-xs text-muted-foreground">
              {widthName}
            </span>
          </div>
          <ToggleGroup<ResourceBorderWidth>
            aria-labelledby={widthLabel}
            value={[value.width]}
            onValueChange={([width]) => {
              if (width !== undefined) onValueChange({ ...value, width });
            }}
            className="grid grid-cols-4 gap-[2px]"
          >
            {RESOURCE_BORDER_WIDTHS.map((entry) => (
              <WidthItem
                key={entry.value}
                value={entry.value}
                aria-label={entry.label}
                title={entry.label}
                className={sampleItem}
              >
                {entry.value === 'none' ? (
                  <Ban aria-hidden size={14} />
                ) : (
                  <LineSample strokeWidth={SAMPLE_WIDTH[entry.value]} dash={undefined} />
                )}
              </WidthItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-col gap-1.5">
          <span id={styleLabel} className={sectionLabel}>
            Style
          </span>
          <ToggleGroup<ResourceBorderStyle>
            aria-labelledby={styleLabel}
            value={[value.style]}
            disabled={noBorder}
            onValueChange={([style]) => {
              if (style !== undefined) onValueChange({ ...value, style });
            }}
            className="grid grid-cols-3 gap-[2px]"
          >
            {RESOURCE_BORDER_STYLES.map((entry) => (
              <StyleItem
                key={entry.value}
                value={entry.value}
                aria-label={entry.label}
                title={entry.label}
                className="h-8 p-[0.3rem]"
              >
                <LineSample strokeWidth={2.5} dash={SAMPLE_DASH[entry.value]} />
              </StyleItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <span className={sectionLabel}>Opacity</span>
            <span aria-hidden className="text-chrome-xs text-muted-foreground tabular-nums">
              {value.opacity}%
            </span>
          </div>
          <Slider
            value={value.opacity}
            min={0}
            max={100}
            step={25}
            largeStep={25}
            disabled={noBorder}
            getAriaLabel={() => 'Opacity'}
            getAriaValueText={(_formatted, raw) => `${raw}%`}
            onValueChange={(next) => {
              const opacity = clampResourceBorderOpacity(next);
              if (opacity !== value.opacity) onValueChange({ ...value, opacity });
            }}
            className="py-1"
          />
          <div
            aria-hidden
            className="flex justify-between text-chrome-2xs text-muted-foreground tabular-nums data-disabled:opacity-50"
            data-disabled={noBorder ? '' : undefined}
          >
            {RESOURCE_BORDER_OPACITIES.map((step) => (
              <span key={step}>{step}</span>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
