import { Ban } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './components/dropdown-menu';
import { railCommandTooltip } from './rail-command-tooltip';
import { ResourceRailAction } from './ResourceRailActions';
import { SwatchMenuRadioGroup, swatchPanelClassName } from './SwatchMenu';
import {
  borderWithOpacity,
  borderWithStyle,
  borderWithWidth,
  RESOURCE_BORDER_OPACITY_CHOICES,
  RESOURCE_BORDER_STYLES,
  RESOURCE_BORDER_WIDTHS,
  resourceBorderGlyphStroke,
  resourceBorderOpacityChoice,
  resourceBorderStyleable,
  type ResourceBorder,
  type ResourceBorderGlyphUse,
  type ResourceBorderOpacityChoice,
  type ResourceBorderStyle,
  type ResourceBorderWidth,
} from './resource-border';

/**
 * A Resource's box drawn with a border: the rail trigger's face, and each
 * swatch in the menu, which previews the whole border with one setting
 * changed. No border draws a no-entry mark.
 */
export function ResourceBorderGlyph({
  border,
  use = 'trigger',
  className,
}: {
  readonly border: ResourceBorder;
  readonly use?: ResourceBorderGlyphUse;
  /** Set by a swatch, which fills the box it is given. */
  readonly className?: string;
}) {
  const stroke = resourceBorderGlyphStroke(border, use);
  return stroke === null ? (
    <Ban aria-hidden className={className} />
  ) : (
    <svg
      aria-hidden
      data-slot="resource-border-glyph"
      viewBox="0 0 24 24"
      fill="none"
      className={className}
    >
      <rect x={4} y={4} width={16} height={16} rx={2.5} stroke="currentColor" {...stroke} />
    </svg>
  );
}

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
 * Choose a Resource's border from its rail: Width…, Style… and Opacity…, each
 * a submenu of swatches.
 *
 * The Graph menu's Colour… and Shape… are the pattern (UI-22, UI-24): the
 * trigger is a rail command, as the actions menu's is, and each submenu is
 * `SwatchMenuRadioGroup`, the menu's own radio group, so the keyboard, focus
 * and dismissal are Base UI Menu's. Choosing a swatch commits it and closes
 * the menu.
 *
 * Every swatch draws the whole border as it would be with that one choice
 * taken, so Opacity… shows the current width and style at each strength.
 * With no border there is no style or opacity to draw, so Style… and
 * Opacity… are unavailable while the width is `none`; they keep their values
 * for when a width is chosen again, as Shape… is unavailable with Colour….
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
  const label = `Border of Resource ${name}`;
  const styleable = resourceBorderStyleable(value);

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={label}
        data-slot="resource-border-trigger"
        render={<ResourceRailAction tooltip={railCommandTooltip(label, name)} />}
      >
        <ResourceBorderGlyph border={value} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="nokey w-40">
        <DropdownMenuGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Width…</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={swatchPanelClassName}>
              <SwatchMenuRadioGroup<ResourceBorderWidth>
                entries={RESOURCE_BORDER_WIDTHS}
                value={value.width}
                onValueChange={(width) => onValueChange(borderWithWidth(value, width))}
                aria-label="Border width"
                checkPlacement="corner"
                renderSwatch={(width) => (
                  <ResourceBorderGlyph
                    border={borderWithWidth(value, width)}
                    use="swatch"
                    className="size-full"
                  />
                )}
              />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={!styleable}>Style…</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={swatchPanelClassName}>
              <SwatchMenuRadioGroup<ResourceBorderStyle>
                entries={RESOURCE_BORDER_STYLES}
                value={value.style}
                onValueChange={(style) => onValueChange(borderWithStyle(value, style))}
                disabled={!styleable}
                aria-label="Border style"
                checkPlacement="corner"
                renderSwatch={(style) => (
                  <ResourceBorderGlyph
                    border={borderWithStyle(value, style)}
                    use="swatch"
                    className="size-full"
                  />
                )}
              />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={!styleable}>Opacity…</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={swatchPanelClassName}>
              <SwatchMenuRadioGroup<ResourceBorderOpacityChoice>
                entries={RESOURCE_BORDER_OPACITY_CHOICES}
                value={resourceBorderOpacityChoice(value.opacity)}
                onValueChange={(choice) => onValueChange(borderWithOpacity(value, choice))}
                disabled={!styleable}
                aria-label="Border opacity"
                checkPlacement="corner"
                renderSwatch={(choice) => (
                  <ResourceBorderGlyph
                    border={borderWithOpacity(value, choice)}
                    use="swatch"
                    className="size-full"
                  />
                )}
              />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
