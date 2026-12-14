import { Square } from 'lucide-react';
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
  type ResourceBorderOpacityChoice,
  type ResourceBorderStyle,
  type ResourceBorderWidth,
} from './resource-border';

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
  readonly disabled?: boolean;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly defaultOpen?: boolean;
}

export function ResourceBorderMenu({
  value,
  onValueChange,
  disabled = false,
  open,
  onOpenChange,
  defaultOpen,
}: ResourceBorderMenuProps) {
  const adjustable = resourceBorderAdjustable(value);

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="Border"
        data-slot="resource-border-trigger"
        render={<ResourceRailAction tooltip="Border" />}
      >
        <Square aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" sideOffset={16} align="start" className="w-72">
        <DropdownMenuCheckboxItem
          checked={value.shown}
          onCheckedChange={(shown) => onValueChange(borderShown(value, shown))}
        >
          Show border
        </DropdownMenuCheckboxItem>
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
