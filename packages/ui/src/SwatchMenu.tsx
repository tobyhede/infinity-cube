import type { ReactNode } from 'react';
import { Menu as MenuPrimitive } from '@base-ui/react/menu';
import { Check } from 'lucide-react';
import { DropdownMenuLabel, DropdownMenuRadioGroup } from './components/dropdown-menu';
import { cn } from './lib/utils';

/** Panel sizing shared by every surface that hosts swatches: the Graph menu's submenus and `PaletteColorPicker`'s popover. */
export const swatchPanelClassName = 'nokey w-[6.75rem] p-[0.6rem]';

/** One choice a swatch menu offers: the value it chooses and the name it is read by. */
export interface SwatchEntry<Value extends string> {
  readonly value: Value;
  readonly label: string;
}

export interface SwatchMenuRadioGroupProps<Value extends string> {
  readonly entries: readonly SwatchEntry<Value>[];
  readonly value: Value | null | undefined;
  readonly onValueChange: (value: Value) => void;
  /** Draws one choice's swatch, filling the square box the item gives it. */
  readonly renderSwatch: (value: Value) => ReactNode;
  readonly disabled?: boolean;
  readonly 'aria-label': string;
  /**
   * Where the current choice's check sits: over the swatch, for a swatch that
   * is only a fill, or clear of it at the corner, for a swatch drawing a glyph
   * the check would cover.
   */
  readonly checkPlacement?: 'over' | 'corner';
  /**
   * A caption drawn above the swatches, which also names the group: for a
   * menu holding several groups at once rather than one submenu of them.
   */
  readonly label?: string;
  /** Two columns, as a submenu draws them, or every choice in one row. */
  readonly arrangement?: SwatchMenuArrangement;
  /**
   * Whether choosing closes the menu. A submenu of one setting closes, as every
   * menu choice does; a menu of several settings changed together stays open
   * until Escape or a press outside.
   */
  readonly closeOnChoose?: boolean;
  /**
   * Whether each swatch draws its edge at rest (`framed`) or only on hover
   * and when chosen (`bare`). A swatch whose mark can be
   * faint or absent, such as a border at 0%, needs its own edge to read as a
   * choice and not as a gap; a colour fill draws its own.
   */
  readonly edge?: SwatchMenuEdge;
}

export type SwatchMenuEdge = 'framed' | 'bare';

const SWATCH_EDGE = {
  framed: 'border-border',
  bare: 'border-transparent hover:border-border',
} as const satisfies Record<SwatchMenuEdge, string>;

export type SwatchMenuArrangement = 'grid' | 'row';

const SWATCH_ARRANGEMENT = {
  grid: 'grid grid-cols-2 gap-[0.35rem]',
  row: 'flex gap-[0.35rem]',
} as const satisfies Record<SwatchMenuArrangement, string>;

/**
 * A closed set of choices drawn as square swatches inside a menu, in a
 * two-column grid or one row, each named only by its accessible label,
 * tooltip and typeahead label.
 *
 * It is the menu's own radio group — `menuitemradio` items in a `group` — laid
 * out and drawn as swatches, so the keyboard, focus and dismissal are Base UI
 * Menu's: the arrows move the highlight without choosing, Enter, Space or a
 * press chooses and, unless `closeOnChoose` is off, closes the menu, ArrowLeft
 * closes a submenu onto its trigger, and typing a label's first letters highlights it
 * (`GraphMenuActions.test.tsx` holds each). The current choice takes the
 * selected treatment and a check — over a fill, and at the corner of a glyph
 * it would otherwise cover.
 *
 * **Deviation from the registry item (shadcn-first-ui).** Considered: the
 * registry's `DropdownMenuRadioItem`, over Base UI `Menu.RadioItem`. It draws
 * a text row with its check fixed at the right edge, and the requirement is a
 * square swatch whose check sits over the fill or at its corner (ADR 0104,
 * ADR 0105) — a variant cannot move an indicator the component renders itself.
 * So each item is Base UI's `Menu.RadioItem` directly, styled as a swatch; no
 * behaviour is added, and every key, focus and dismissal rule stays Base UI
 * Menu's. The registry item's generic exists to hold item values to the
 * group's type; here every item value is read from `entries`, which is typed
 * `Value`, so the group and its items cannot disagree.
 */
export function SwatchMenuRadioGroup<Value extends string>({
  entries,
  value,
  onValueChange,
  renderSwatch,
  disabled = false,
  'aria-label': ariaLabel,
  checkPlacement = 'over',
  label,
  arrangement = 'grid',
  closeOnChoose = true,
  edge = 'bare',
}: SwatchMenuRadioGroupProps<Value>) {
  return (
    <DropdownMenuRadioGroup<Value | null>
      aria-label={ariaLabel}
      value={value ?? null}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      disabled={disabled}
    >
      {label === undefined ? null : <DropdownMenuLabel>{label}</DropdownMenuLabel>}
      <div className={SWATCH_ARRANGEMENT[arrangement]}>
        {entries.map((entry) => (
          <MenuPrimitive.RadioItem
            key={entry.value}
            value={entry.value}
            label={entry.label}
            aria-label={entry.label}
            title={entry.label}
            closeOnClick={closeOnChoose}
            data-slot="swatch-menu-radio-item"
            className={cn(
              'relative flex cursor-pointer items-center justify-center rounded-chrome-md border p-[0.35rem] outline-hidden transition-[background-color,border-color] select-none hover:bg-secondary data-checked:border-border data-checked:bg-accent data-disabled:cursor-not-allowed data-disabled:opacity-50 data-highlighted:outline-2 data-highlighted:outline-offset-2 data-highlighted:outline-ring',
              SWATCH_EDGE[edge],
            )}
          >
            <span aria-hidden className="relative flex size-[1.35rem]">
              {renderSwatch(entry.value)}
              {checkPlacement === 'over' ? (
                <MenuPrimitive.RadioItemIndicator
                  aria-hidden
                  className="absolute inset-0 m-auto flex items-center justify-center"
                >
                  <Check
                    size={12}
                    strokeWidth={3}
                    className="text-foreground drop-shadow-[0_0_1px_rgba(0,0,0,0.85)]"
                  />
                </MenuPrimitive.RadioItemIndicator>
              ) : null}
            </span>
            {checkPlacement === 'corner' ? (
              <MenuPrimitive.RadioItemIndicator
                aria-hidden
                className="absolute -top-0.75 -right-0.75 flex size-2.5 items-center justify-center rounded-full bg-background text-foreground ring-1 ring-border"
              >
                <Check size={8} strokeWidth={3.5} />
              </MenuPrimitive.RadioItemIndicator>
            ) : null}
          </MenuPrimitive.RadioItem>
        ))}
      </div>
    </DropdownMenuRadioGroup>
  );
}
