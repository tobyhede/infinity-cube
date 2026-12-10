import * as React from 'react';
import { Drawer as DrawerPrimitive } from '@base-ui/react/drawer';

import { cn } from '#lib/utils';

/*
 * shadcn's `base-nova` Drawer (`registry/base-nova/ui/drawer.tsx`, shadcn
 * 4.24.1) over Base UI, written out by hand because the registry item's
 * install step asks for a package named `cn` (issue #714). Only `EditorDrawer`
 * composes it, so `@project/ui` exports none of it (ADR 0192).
 *
 * It differs from that source in these ways, each recorded here so a refresh
 * can re-apply it:
 *
 * - **It is drawn inside a container, not over the page.** `DrawerViewport`
 *   is its own component, taking the `container` its portal renders into and
 *   filling it (`absolute`, not `fixed`). `DrawerContent` is the popup alone
 *   and fills whatever the caller puts it in, which is a Resizable panel.
 * - **The viewport is a size container** (`@container`), so what draws inside
 *   can answer the container's width rather than the window's.
 * - **Swipe to dismiss is off.** The content stops the presses that would
 *   begin one from reaching the viewport, which owns the gesture.
 * - **Only the side edges are kept.** The bottom and top sheets, their swipe
 *   handle, snap points, nested stacking, `DrawerTrigger`, `DrawerClose`,
 *   `DrawerOverlay`, `DrawerTitle` and `DrawerDescription` are left out, as
 *   nothing draws them. A title would also name the popup over the name its
 *   owner gives it.
 * - **The popup paints chrome paper** (`bg-card`) with square corners and the
 *   chrome's border, as the Command Dock does, and its width is its parent's.
 */

type DrawerSide = 'left' | 'right';

const DrawerSideContext = React.createContext<DrawerSide>('right');

function Drawer({
  modal = true,
  swipeDirection = 'right',
  ...props
}: Omit<DrawerPrimitive.Root.Props, 'swipeDirection'> & {
  readonly swipeDirection?: DrawerSide;
}) {
  return (
    <DrawerSideContext.Provider value={swipeDirection}>
      <DrawerPrimitive.Root
        data-slot="drawer"
        modal={modal}
        swipeDirection={swipeDirection}
        {...props}
      />
    </DrawerSideContext.Provider>
  );
}

function DrawerPortal(props: DrawerPrimitive.Portal.Props) {
  return <DrawerPrimitive.Portal data-slot="drawer-portal" {...props} />;
}

const stopSwipe = (event: React.SyntheticEvent): void => event.stopPropagation();

/** The portal into `container` and the viewport that fills it, around what holds the popup. */
function DrawerViewport({
  container,
  className,
  ...props
}: DrawerPrimitive.Viewport.Props & {
  readonly container?: DrawerPrimitive.Portal.Props['container'];
}) {
  return (
    <DrawerPortal container={container}>
      <DrawerPrimitive.Viewport
        data-slot="drawer-viewport"
        className={cn('@container pointer-events-none absolute inset-0 select-none', className)}
        {...props}
      />
    </DrawerPortal>
  );
}

function DrawerContent({ className, children, ...props }: DrawerPrimitive.Popup.Props) {
  const side = React.useContext(DrawerSideContext);
  return (
    <DrawerPrimitive.Popup
      data-slot="drawer-popup"
      data-side={side}
      className={cn(
        'group/drawer-popup pointer-events-auto relative flex h-full min-h-0 w-full flex-row border-border bg-card text-sm text-card-foreground outline-none select-none',
        'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform',
        'data-[side=right]:border-l data-[side=right]:[--closed-transform:translate3d(calc(100%+2px),0,0)]',
        'data-[side=left]:border-r data-[side=left]:[--closed-transform:translate3d(calc(-100%-2px),0,0)]',
        'data-ending-style:transform-(--closed-transform) data-starting-style:transform-(--closed-transform)',
        className,
      )}
      {...props}
    >
      <DrawerPrimitive.Content
        data-slot="drawer-content"
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden select-text"
        onPointerDown={stopSwipe}
        onTouchStart={stopSwipe}
      >
        {children}
      </DrawerPrimitive.Content>
    </DrawerPrimitive.Popup>
  );
}

function DrawerHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="drawer-header"
      className={cn('flex shrink-0 items-center gap-2 px-4 py-2', className)}
      {...props}
    />
  );
}

function DrawerFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="drawer-footer"
      className={cn('mt-auto flex shrink-0 items-center gap-2 px-4 py-2', className)}
      {...props}
    />
  );
}

export { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerPortal, DrawerViewport };
export type { DrawerSide };
