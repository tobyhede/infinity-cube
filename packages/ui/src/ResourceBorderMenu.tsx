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
  resourceBorderDescription,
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
function ResourceBorderGlyph({ border }: { readonly border: ResourceBorder }) {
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

interface ResourceBorderMenuProps {
  readonly value: ResourceBorder;
  readonly onValueChange: (border: ResourceBorder) => void;
  /** The Resource's name for the full settings menu's trigger (UI-112). */
  readonly name: string;
  readonly defaultOpen?: boolean;
  /** Only offer visibility, while keeping the border's other settings. */
  readonly toggleOnly?: boolean;
}

function BorderChoices<T extends string>({
  label,
  value,
  choices,
  disabled,
  onChange,
  stroke,
}: {
  readonly label: string;
  readonly value: T;
  readonly choices: readonly { readonly value: T; readonly label: string }[];
  readonly disabled: boolean;
  readonly onChange: (choice: T) => void;
  readonly stroke: (choice: T) => LineSampleStroke;
}) {
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuRadioGroup<T> value={value} onValueChange={onChange} disabled={disabled}>
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        {choices.map((entry) => (
          <DropdownMenuRadioItem<T> key={entry.value} value={entry.value} className="gap-2">
            <LineSample stroke={stroke(entry.value)} />
            {entry.label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}

export function ResourceBorderMenu({
  value,
  onValueChange,
  name,
  defaultOpen,
  toggleOnly = false,
}: ResourceBorderMenuProps) {
  const label = toggleOnly ? 'Border' : `Border of Resource ${name}`;
  const adjustable = resourceBorderAdjustable(value);

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        aria-label={`${label}: ${description}`}
        data-slot="resource-border-trigger"
        render={<ResourceRailAction tooltip={railCommandTooltip(label, name)} />}
      >
        <ResourceBorderGlyph border={value} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="right"
        sideOffset={16}
        align="start"
        className={toggleOnly ? 'w-max' : 'w-72'}
      >
        <DropdownMenuCheckboxItem
          checked={value.shown}
          closeOnClick={false}
          onCheckedChange={(shown) => onValueChange(borderShown(value, shown))}
        >
          {toggleOnly ? 'Show border' : 'Border'}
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
