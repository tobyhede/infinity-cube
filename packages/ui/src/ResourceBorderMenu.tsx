import { useId } from 'react';
import { Ban } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './Popover';
import { Field, FieldGroup, FieldTitle } from './components/field';
import { Slider } from './components/slider';
import { ToggleGroup, ToggleGroupItem } from './components/toggle-group';
import { ToolbarButton } from './components/toolbar';
import { Tooltip, TooltipContent, TooltipTrigger } from './components/tooltip';
import { railCommandTooltip } from './rail-command-tooltip';
import {
  borderWithOpacity,
  borderWithStyle,
  borderWithWidth,
  offerResourceBorder,
  RESOURCE_BORDER_STYLES,
  RESOURCE_BORDER_WIDTHS,
  resourceBorderGlyphStroke,
  resourceBorderOpacityLabel,
  resourceBorderStyleLabel,
  resourceBorderWidthLabel,
  strokeDash,
  WIDTH_SAMPLE_STROKE,
  type ResourceBorder,
  type ResourceBorderStyle,
  type ResourceBorderWidth,
  type StrokeDash,
} from './resource-border';

const SOLID = strokeDash('solid', 'sample');

/** A horizontal line in a 20-unit frame: one width's or one style's sample. */
function LineSample({
  strokeWidth,
  dash,
}: {
  readonly strokeWidth: number;
  readonly dash: StrokeDash;
}) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-full">
      <line
        x1={3}
        y1={10}
        x2={17}
        y2={10}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        {...dash}
      />
    </svg>
  );
}

/**
 * The trigger's face: a Resource's box drawn with the border it has, so the
 * rail says what the menu would change before it is opened.
 */
export function ResourceBorderGlyph({ border }: { readonly border: ResourceBorder }) {
  const stroke = resourceBorderGlyphStroke(border);
  return stroke === null ? (
    <Ban aria-hidden />
  ) : (
    <svg aria-hidden data-slot="resource-border-glyph" viewBox="0 0 24 24">
      <rect
        x={4}
        y={4}
        width={16}
        height={16}
        rx={2.5}
        fill="none"
        stroke="currentColor"
        {...stroke}
      />
    </svg>
  );
}

const WidthItem = ToggleGroupItem<ResourceBorderWidth>;
const StyleItem = ToggleGroupItem<ResourceBorderStyle>;

/** The current choice, beside its field's title: the pressed swatch says it to assistive technology. */
const fieldValue =
  'text-sm text-muted-foreground tabular-nums group-data-[disabled=true]/field:opacity-50';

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
 *
 * Every decision is `resource-border.ts`'s (ADR 0184); this only applies them.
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
        className="nokey nodrag nopan"
      >
        <FieldGroup className="gap-4">
          <Field>
            <div className="flex items-baseline justify-between gap-2">
              <FieldTitle id={widthLabel}>Width</FieldTitle>
              <span aria-hidden className={fieldValue}>
                {resourceBorderWidthLabel(value.width)}
              </span>
            </div>
            <ToggleGroup<ResourceBorderWidth>
              aria-labelledby={widthLabel}
              value={[value.width]}
              onValueChange={(pressed) =>
                offerResourceBorder(borderWithWidth(value, pressed), onValueChange)
              }
              className="gap-[0.35rem]"
            >
              {RESOURCE_BORDER_WIDTHS.map((entry) => (
                <WidthItem
                  key={entry.value}
                  value={entry.value}
                  aria-label={entry.label}
                  title={entry.label}
                  className="p-[0.35rem]"
                >
                  <span aria-hidden className="flex size-[1.35rem]">
                    {entry.value === 'none' ? (
                      <Ban aria-hidden className="size-full p-[0.15rem]" />
                    ) : (
                      <LineSample strokeWidth={WIDTH_SAMPLE_STROKE[entry.value]} dash={SOLID} />
                    )}
                  </span>
                </WidthItem>
              ))}
            </ToggleGroup>
          </Field>

          <Field data-disabled={noBorder}>
            <div className="flex items-baseline justify-between gap-2">
              <FieldTitle id={styleLabel}>Style</FieldTitle>
              <span aria-hidden className={fieldValue}>
                {resourceBorderStyleLabel(value.style)}
              </span>
            </div>
            <ToggleGroup<ResourceBorderStyle>
              aria-labelledby={styleLabel}
              value={[value.style]}
              disabled={noBorder}
              onValueChange={(pressed) =>
                offerResourceBorder(borderWithStyle(value, pressed), onValueChange)
              }
              className="gap-[0.35rem]"
            >
              {RESOURCE_BORDER_STYLES.map((entry) => (
                <StyleItem
                  key={entry.value}
                  value={entry.value}
                  aria-label={entry.label}
                  title={entry.label}
                  className="p-[0.35rem]"
                >
                  <span aria-hidden className="flex size-[1.35rem]">
                    <LineSample strokeWidth={2.5} dash={strokeDash(entry.value, 'sample')} />
                  </span>
                </StyleItem>
              ))}
            </ToggleGroup>
          </Field>

          <Field data-disabled={noBorder}>
            <div className="flex items-baseline justify-between gap-2">
              <FieldTitle>Opacity</FieldTitle>
              <span aria-hidden className={fieldValue}>
                {resourceBorderOpacityLabel(value.opacity)}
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
              getAriaValueText={(_formatted, raw) => resourceBorderOpacityLabel(raw)}
              onValueChange={(next) =>
                offerResourceBorder(borderWithOpacity(value, next), onValueChange)
              }
              className="py-1.5"
            />
          </Field>
        </FieldGroup>
      </PopoverContent>
    </Popover>
  );
}
