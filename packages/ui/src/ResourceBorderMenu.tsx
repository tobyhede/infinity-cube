import { BorderIcon } from './icons';
import { railCommandTooltip } from './rail-command-tooltip';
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
  resourceBorderOpacityChoice,
  styleSampleStroke,
  widthSampleStroke,
  type LineSampleStroke,
  type ResourceBorder,
} from './resource-border';

/** A horizontal line in a 20-unit frame: a menu row's icon, sized by the row. */
function LineSample({ stroke }: { readonly stroke: LineSampleStroke }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20">
      <line x1={3} y1={10} x2={17} y2={10} stroke="currentColor" {...stroke} />
      {stroke.strokeOpacity === 0 && (
        <path d="M4 16 16 4" stroke="currentColor" strokeWidth={1.5} />
      )}
    </svg>
  );
}

/** One captioned radio group of the menu: a line sample and title per choice. */
function BorderChoiceGroup<T extends string>({
  label,
  choices,
  value,
  onValueChange,
  sample,
  disabled,
}: {
  readonly label: string;
  readonly choices: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onValueChange: (value: T) => void;
  readonly sample: (value: T) => LineSampleStroke;
  readonly disabled: boolean;
}) {
  return (
    <DropdownMenuRadioGroup<T> value={value} onValueChange={onValueChange} disabled={disabled}>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      {choices.map((entry) => (
        <DropdownMenuRadioItem<T> key={entry.value} value={entry.value} className="gap-2">
          <LineSample stroke={sample(entry.value)} />
          {entry.label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

export interface ResourceBorderMenuProps {
  readonly name: string;
  readonly value: ResourceBorder;
  readonly onValueChange: (border: ResourceBorder) => void;
  readonly disabled?: boolean;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly defaultOpen?: boolean;
}

export function ResourceBorderMenu({
  name,
  value,
  onValueChange,
  disabled = false,
  open,
  onOpenChange,
  defaultOpen,
}: ResourceBorderMenuProps) {
  const label = `Border of Resource ${name}`;
  const adjustable = resourceBorderAdjustable(value);

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={label}
        data-slot="resource-border-trigger"
        render={<ResourceRailAction tooltip={railCommandTooltip(label, name)} />}
      >
        <BorderIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" sideOffset={16} align="start" className="w-72">
        <DropdownMenuCheckboxItem
          checked={value.shown}
          onCheckedChange={(shown) => onValueChange(borderShown(value, shown))}
        >
          Show border
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <BorderChoiceGroup
          label="Width"
          choices={RESOURCE_BORDER_WIDTHS}
          value={value.width}
          onValueChange={(width) => onValueChange(borderWithWidth(value, width))}
          sample={widthSampleStroke}
          disabled={!adjustable}
        />
        <DropdownMenuSeparator />
        <BorderChoiceGroup
          label="Style"
          choices={RESOURCE_BORDER_STYLES}
          value={value.style}
          onValueChange={(style) => onValueChange(borderWithStyle(value, style))}
          sample={styleSampleStroke}
          disabled={!adjustable}
        />
        <DropdownMenuSeparator />
        <BorderChoiceGroup
          label="Opacity"
          choices={RESOURCE_BORDER_OPACITY_CHOICES}
          value={resourceBorderOpacityChoice(value.opacity)}
          onValueChange={(choice) => onValueChange(borderWithOpacity(value, choice))}
          sample={(choice) => opacitySampleStroke(value, choice)}
          disabled={!adjustable}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
