import { useId } from 'react';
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
  resourceBorderDescription,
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

interface ResourceBorderMenuProps {
  readonly name: string;
  readonly value: ResourceBorder;
  readonly onValueChange: (border: ResourceBorder) => void;
  readonly defaultOpen?: boolean;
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
  name,
  value,
  onValueChange,
  defaultOpen,
}: ResourceBorderMenuProps) {
  const descriptionId = useId();
  const label = `Border of Resource ${name}`;

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        aria-label={label}
        aria-describedby={descriptionId}
        data-slot="resource-border-trigger"
        render={<ResourceRailAction tooltip={railCommandTooltip(label, name)} />}
      >
        <BorderIcon aria-hidden />
        <span hidden id={descriptionId}>
          {resourceBorderDescription(value)}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" sideOffset={16} align="start" className="w-72">
        <DropdownMenuCheckboxItem
          checked={value.shown}
          closeOnClick={false}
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
          disabled={!value.shown}
        />
        <DropdownMenuSeparator />
        <BorderChoiceGroup
          label="Style"
          choices={RESOURCE_BORDER_STYLES}
          value={value.style}
          onValueChange={(style) => onValueChange(borderWithStyle(value, style))}
          sample={styleSampleStroke}
          disabled={!value.shown}
        />
        <DropdownMenuSeparator />
        <BorderChoiceGroup
          label="Opacity"
          choices={RESOURCE_BORDER_OPACITY_CHOICES}
          value={resourceBorderOpacityChoice(value.opacity)}
          onValueChange={(choice) => onValueChange(borderWithOpacity(value, choice))}
          sample={(choice) => opacitySampleStroke(value, choice)}
          disabled={!value.shown}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
