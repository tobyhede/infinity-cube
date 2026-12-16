import * as ResizablePrimitive from 'react-resizable-panels';

import { cn } from '#lib/utils';

/*
 * shadcn's `base-nova` Resizable (`registry/base-nova/ui/resizable.tsx`,
 * shadcn 4.24.1) over `react-resizable-panels`, written out by hand because
 * the registry item's install step asks for a package named `cn` (issue #714).
 * The Editor Drawer and the Ladle split review compose these primitives.
 *
 * It differs from that source in two ways. The group reports a finished
 * resize as `onResized`, saying whether the person made it, so the library's
 * name for that event stays in this module, the only one that imports the
 * library. And the handle's grip is a child the
 * caller styles, drawn when `withHandle` is set, with the chrome's border
 * colour until the handle is hovered, focused or dragged. Hover is read from
 * the library's `data-separator` state, since its hit area is wider than the
 * handle's own pixel.
 */

function ResizablePanelGroup({
  className,
  onResized,
  ...props
}: Omit<ResizablePrimitive.GroupProps, 'onLayoutChanged'> & {
  /** After a resize settles; `byPerson` is false for one the group made itself. */
  readonly onResized?: (byPerson: boolean) => void;
}) {
  return (
    <ResizablePrimitive.Group
      data-slot="resizable-panel-group"
      className={cn('flex h-full w-full aria-[orientation=vertical]:flex-col', className)}
      onLayoutChanged={(_, { isUserInteraction }) => onResized?.(isUserInteraction)}
      {...props}
    />
  );
}

function ResizablePanel(props: ResizablePrimitive.PanelProps) {
  return <ResizablePrimitive.Panel data-slot="resizable-panel" {...props} />;
}

function ResizableHandle({
  withHandle,
  className,
  ...props
}: ResizablePrimitive.SeparatorProps & {
  readonly withHandle?: boolean;
}) {
  return (
    <ResizablePrimitive.Separator
      data-slot="resizable-handle"
      className={cn(
        'group/handle relative flex w-px items-center justify-center bg-border ring-offset-background after:absolute after:inset-y-0 after:left-1/2 after:w-1 after:-translate-x-1/2 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:left-0 aria-[orientation=horizontal]:after:h-1 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:translate-x-0 aria-[orientation=horizontal]:after:-translate-y-1/2 [&[aria-orientation=horizontal]>div]:rotate-90',
        'data-[separator=active]:bg-accent data-[separator=hover]:bg-accent',
        className,
      )}
      {...props}
    >
      {withHandle && (
        <div className="z-10 flex h-6 w-1 shrink-0 rounded-lg bg-border group-focus-visible/handle:bg-ring group-data-[separator=active]/handle:bg-accent group-data-[separator=hover]/handle:bg-accent" />
      )}
    </ResizablePrimitive.Separator>
  );
}

export type { PanelImperativeHandle } from 'react-resizable-panels';
export { ResizableHandle, ResizablePanel, ResizablePanelGroup };
