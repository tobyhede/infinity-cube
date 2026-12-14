import { Slider as SliderPrimitive } from '@base-ui/react/slider';
import { cn } from '../lib/utils';

type SliderProps<Value extends number | readonly number[]> = SliderPrimitive.Root.Props<Value> & {
  /** Accessible name for each thumb, by index, as required by Base UI. */
  getAriaLabel?: SliderPrimitive.Thumb.Props['getAriaLabel'];
  /**
   * What the thumb announces instead of its raw number.
   *
   * A thumb's own prop in Base UI, forwarded here for the same reason
   * `getAriaLabel` is: a caller composes the Root and never reaches the thumbs
   * this component renders for it. Needed wherever the track's units are not
   * the units the author is changing.
   */
  getAriaValueText?: SliderPrimitive.Thumb.Props['getAriaValueText'];
};

/**
 * The registry's `base-nova` slider, with one InfinityCube extension: the
 * track is `bg-foreground/15`, not the registry's `bg-muted`. This theme's
 * `--muted` is a step off `--card`, so on a popover the unfilled track could
 * not be seen; a tint of the foreground reads on a card, on the zoom control's
 * `--background` panel and under the dark theme alike. Re-apply it after a
 * registry update.
 */
function Slider<Value extends number | readonly number[]>({
  className,
  defaultValue,
  getAriaLabel,
  getAriaValueText,
  value,
  min = 0,
  max = 100,
  ...props
}: SliderProps<Value>) {
  const values = Array.isArray(value)
    ? value
    : value !== undefined
      ? [value]
      : Array.isArray(defaultValue)
        ? defaultValue
        : defaultValue !== undefined
          ? [defaultValue]
          : [min];

  return (
    <SliderPrimitive.Root
      className={cn('data-horizontal:w-full data-vertical:h-full', className)}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative grow overflow-hidden rounded-full bg-foreground/15 select-none data-horizontal:h-1 data-horizontal:w-full data-vertical:h-full data-vertical:w-1"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="bg-primary select-none data-horizontal:h-full data-vertical:w-full"
          />
        </SliderPrimitive.Track>
        {Array.from({ length: values.length }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            index={index}
            getAriaLabel={getAriaLabel}
            getAriaValueText={getAriaValueText}
            className="relative block size-3 shrink-0 rounded-full border border-ring bg-background ring-ring/50 transition-[color,box-shadow] select-none after:absolute after:-inset-2 hover:ring-3 focus-visible:ring-3 focus-visible:outline-hidden active:ring-3 disabled:pointer-events-none disabled:opacity-50"
          />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
