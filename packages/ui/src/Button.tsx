import { forwardRef, type ComponentProps } from 'react';
import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './lib/utils';

/**
 * What a quiet button does when it is pointed at, disclosing, or unavailable.
 *
 * Shared by `ghost` and `receded`, which differ in resting ink and in nothing
 * else — a treatment written twice is a treatment that gets changed once.
 *
 * **The open state belongs here and not to the surface that mounts one.** A
 * trigger with something open should read as open, and `aria-expanded` is the
 * attribute every disclosing control already carries: Base UI sets it on any
 * trigger that discloses, so a control added later is covered without being
 * told. It is a step above the hover fill and no more — an open disclosure is
 * already announced by the surface hanging off it, and a trigger that also
 * inverted would read as a selected mode — which is why it takes the hover
 * fill and the hover ink and leaves the border alone. Do not declare it again in
 * a surface's stylesheet: that would make an application sheet a second owner
 * of a shared Button's appearance.
 *
 * **Unavailable is spelled twice, because a toolbar item spells it the other
 * way.** `:disabled` is the native property; a Base UI toolbar item stays
 * focusable while unavailable and so carries `aria-disabled` and *not* the
 * property (`components/toolbar.tsx`) — which `:disabled` does not match, so
 * `disabled:opacity-50` alone would reach no command on the Command Dock or on a
 * Resource's rail. An unavailable command would then draw at full ink and take
 * the hover fill, reading as operable while doing nothing: a Space
 * Resource's Close while a source edit is open in the Map it draws is exactly
 * that control (ADR 0203 keeps it in place and unavailable). The quieting is the same opacity the property gets, in the base
 * recipe below; what belongs here is withdrawing the *feedback*, so an
 * unavailable control does not light up under a pointer that cannot use it.
 */
const quietFeedback =
  'hover:border-border hover:bg-secondary hover:text-secondary-foreground aria-expanded:bg-secondary aria-expanded:text-secondary-foreground disabled:opacity-50 aria-disabled:hover:border-transparent aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground';

/**
 * shadcn-style button. Variants map to the command-surface palette (see
 * `styles.css`): `default` is the accent primary, `secondary` the neutral panel
 * button, `destructive` the panel button with the danger border.
 */
const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center rounded-chrome-md border text-chrome-sm whitespace-nowrap transition-[color,background-color,border-color,opacity] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed aria-disabled:cursor-not-allowed aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          'border-primary bg-primary text-primary-foreground hover:border-accent disabled:opacity-50',
        secondary:
          'border-border bg-secondary text-secondary-foreground hover:border-accent disabled:opacity-50',
        destructive:
          'border-destructive bg-secondary text-destructive hover:border-accent disabled:opacity-50',
        ghost: `border-transparent bg-transparent text-muted-foreground ${quietFeedback}`,
        // A ghost at one step less ink, for a command that names somewhere the
        // reader is *not* — the Command Dock's parent crumb beside the Space
        // they are in. Every quiet control measures identically, so two of them
        // at the same tone read as one list rather than as a place and the
        // volume it sits inside; the receded ink is the difference, and a glyph
        // beside it owes a little more stroke to hold it. The mix is against
        // `transparent` rather than a second ink token so the step is taken
        // from whatever `--muted-foreground` is, in either theme.
        receded: `border-transparent bg-transparent text-[color-mix(in_oklab,var(--muted-foreground)_72%,transparent)] ${quietFeedback}`,
        commit:
          'border-chrome-accent border-transparent border-b-primary bg-transparent text-foreground hover:border-primary disabled:opacity-50',
        // A command set in a sentence's line, after it: no box of its own, in
        // the sentence's colour and underlined, so it takes no row more than
        // the sentence it follows. Its padding is taken away below, whatever
        // the size, so it sits on the sentence's baseline.
        link: 'h-auto border-transparent bg-transparent align-baseline text-inherit underline underline-offset-2 hover:decoration-2 disabled:opacity-50',
      },
      size: {
        default: 'px-[0.8rem] py-[0.4rem]',
        // The small text button the command surfaces are built from. Named for
        // the shape rather than for a place: `Toolbar` is a component whose own
        // items are `size: 'icon'`, so a size named for the toolbar would name
        // neither where it is used nor what a toolbar carries. Padding only:
        // type size is the base recipe's `text-chrome-sm`, the same step every
        // other size draws from.
        compact: "px-[11px] py-[6px] [&_svg:not([class*='size-'])]:size-3.5",
        icon: 'size-7 p-0',
      },
    },
    compoundVariants: [{ variant: 'link', className: 'p-0' }],
    defaultVariants: {
      variant: 'secondary',
      size: 'default',
    },
  },
);

export type ButtonProps = Omit<ComponentProps<typeof ButtonPrimitive>, 'className'> &
  VariantProps<typeof buttonVariants> & { className?: string };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, type = 'button', ...props },
  ref,
) {
  return (
    <ButtonPrimitive
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
});

export { buttonVariants };
