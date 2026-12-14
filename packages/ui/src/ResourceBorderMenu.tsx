import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './components/dropdown-menu';
import { railCommandTooltip } from './rail-command-tooltip';
import { ResourceRailAction } from './ResourceRailActions';
import {
  borderShown,
  borderWithOpacity,
  borderWithStyle,
  borderWithWidth,
  RESOURCE_BORDER_OPACITY_CHOICES,
  RESOURCE_BORDER_STYLES,
  RESOURCE_BORDER_WIDTHS,
  opacitySampleStroke,
  resourceBorderAdjustable,
  resourceBorderMenuOptions,
  resourceBorderGlyphStroke,
  resourceBorderOpacityChoice,
  styleSampleStroke,
  widthSampleStroke,
  type LineSampleStroke,
  type ResourceBorder,
  type ResourceBorderOpacityChoice,
  type ResourceBorderStyle,
  type ResourceBorderWidth,
} from './resource-border';

/**
 * The rail trigger's face: a Resource's box drawn with its border, or, for
 * none, a faint box struck through, the picker convention for "no stroke".
 */
export function ResourceBorderGlyph({ border }: { readonly border: ResourceBorder }) {
  const stroke = resourceBorderGlyphStroke(border);
  return stroke === null ? (
    <svg
      aria-hidden
      data-slot="resource-border-glyph"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
    >
      <rect x={4} y={4} width={16} height={16} rx={2.5} strokeWidth={1.25} strokeOpacity={0.3} />
      <line x1={5} y1={19} x2={19} y2={5} strokeWidth={1.5} strokeLinecap="round" />
    </svg>
  ) : (
    <svg aria-hidden data-slot="resource-border-glyph" viewBox="0 0 24 24" fill="none">
      <rect x={4} y={4} width={16} height={16} rx={2.5} stroke="currentColor" {...stroke} />
    </svg>
  );
}

/** A horizontal line in a 20-unit frame: a menu row's icon, sized by the row. */
function LineSample({ stroke }: { readonly stroke: LineSampleStroke }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20">
      <line x1={3} y1={10} x2={17} y2={10} stroke="currentColor" {...stroke} />
    </svg>
  );
}

export interface ResourceBorderMenuProps {
  readonly value: ResourceBorder;
  readonly onValueChange: (border: ResourceBorder) => void;
  /** The Resource's name for the full settings menu's trigger (UI-112). */
  readonly name: string;
  readonly disabled?: boolean;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly defaultOpen?: boolean;
  /** Only offer visibility, while keeping the border's other settings. */
  readonly toggleOnly?: boolean;
}

/**
 * Choose a Resource's border from its rail.
 *
 * Built as the app's other menus are: a checkbox item turns the border on and
 * off, and Width, Style and Opacity are each a captioned radio group of icon
 * and title rows, as the Dock's position menu and `ChoiceMenu` draw a set
 * (UI-26). Each row's icon is a line sample; Opacity's draws the current width
 * and style at that strength. Choosing a row leaves the menu open, because
 * the settings are changed together; Escape or a press outside closes it.
 * While the border is off the three groups are unavailable and keep their
 * values for when it is turned on again.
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
  toggleOnly = false,
}: ResourceBorderMenuProps) {
  const { label, width, toggle } = resourceBorderMenuOptions(name, toggleOnly);
  const adjustable = resourceBorderAdjustable(value);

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
      <DropdownMenuContent side="right" sideOffset={16} align="start" className={width}>
        <DropdownMenuCheckboxItem
          checked={value.shown}
          closeOnClick={false}
          onCheckedChange={(shown) => onValueChange(borderShown(value, shown))}
        >
          {toggle}
        </DropdownMenuCheckboxItem>
        {!toggleOnly && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup<ResourceBorderWidth>
              value={value.width}
              onValueChange={(width) => onValueChange(borderWithWidth(value, width))}
              disabled={!adjustable}
            >
              <DropdownMenuLabel>Width</DropdownMenuLabel>
              {RESOURCE_BORDER_WIDTHS.map((entry) => (
                <DropdownMenuRadioItem<ResourceBorderWidth>
                  key={entry.value}
                  value={entry.value}
                  className="gap-2"
                >
                  <LineSample stroke={widthSampleStroke(entry.value)} />
                  {entry.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup<ResourceBorderStyle>
              value={value.style}
              onValueChange={(style) => onValueChange(borderWithStyle(value, style))}
              disabled={!adjustable}
            >
              <DropdownMenuLabel>Style</DropdownMenuLabel>
              {RESOURCE_BORDER_STYLES.map((entry) => (
                <DropdownMenuRadioItem<ResourceBorderStyle>
                  key={entry.value}
                  value={entry.value}
                  className="gap-2"
                >
                  <LineSample stroke={styleSampleStroke(entry.value)} />
                  {entry.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup<ResourceBorderOpacityChoice>
              value={resourceBorderOpacityChoice(value.opacity)}
              onValueChange={(choice) => onValueChange(borderWithOpacity(value, choice))}
              disabled={!adjustable}
            >
              <DropdownMenuLabel>Opacity</DropdownMenuLabel>
              {RESOURCE_BORDER_OPACITY_CHOICES.map((entry) => (
                <DropdownMenuRadioItem<ResourceBorderOpacityChoice>
                  key={entry.value}
                  value={entry.value}
                  className="gap-2"
                >
                  <LineSample stroke={opacitySampleStroke(value, entry.value)} />
                  {entry.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
