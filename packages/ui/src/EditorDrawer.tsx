import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Button } from './Button';
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerViewport,
} from './components/drawer';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  type PanelImperativeHandle,
} from './components/resizable';
import { DockLeftIcon, DockRightIcon } from './icons';
import {
  clearDrawerFrameOnUnmount,
  inOrder,
  insetBorders,
  movedFrom,
  moveLabel,
  panelSizes,
  rememberedSide,
  rememberedWidth,
  rememberWidth,
  reportDrawerFrame,
  storeFor,
  watchNarrow,
  type EditorDrawerFrame,
  type EditorDrawerInset,
  type EditorDrawerStorage,
} from './editor-drawer-layout';
import { cn } from './lib/utils';

export type {
  EditorDrawerFrame,
  EditorDrawerInset,
  EditorDrawerSide,
  EditorDrawerStorage,
} from './editor-drawer-layout';

export interface EditorDrawerProps {
  /** Whether an edit is drawn. Only the owner opens and closes the drawer. */
  readonly open: boolean;
  /** The region's name, as `Editing ‹Resource name›` for the selected edit. */
  readonly label: string;
  /** What heads the drawer: a tab for each open edit, naming its Resource. */
  readonly heading: ReactNode;
  /** The selected edit's commands, drawn at the foot. The drawer adds none. */
  readonly commands?: ReactNode;
  /** The editors of the open edits, of which the selected one is shown. */
  readonly children?: ReactNode;
  /**
   * The element the drawer floats over; it must be positioned. Render the
   * drawer after this element in the document, not inside it: Tab from the
   * drawer's last control goes to whatever follows where the drawer is
   * rendered, and the drawer's own content is placed at the end of
   * `container`, so a drawer rendered inside it sends Tab back into itself.
   */
  readonly container: HTMLElement | null;
  /** What the drawer stays clear of on each edge of the container; nothing, when absent. */
  readonly inset?: EditorDrawerInset;
  /**
   * Where side and width are remembered. Absent, the browser's `localStorage`
   * where the page can reach it; `null` remembers nothing. It is read when the
   * drawer mounts: a different store given later is not used.
   */
  readonly storage?: EditorDrawerStorage | null;
  /**
   * Told where the drawer is docked as it mounts and moves sides, and `null`
   * once it unmounts, after it has slid out.
   */
  readonly onFrame?: ((frame: EditorDrawerFrame | null) => void) | undefined;
  readonly popupRef?: Ref<HTMLDivElement>;
  readonly className?: string;
}

/**
 * The surface over the canvas where the open source edits are drawn, one
 * behind each tab, with the selected one shown (ADR 0192, ADR 0193). Built on
 * the shadcn Drawer over Base UI.
 *
 * It floats over `container` and takes no layout space. It is non-modal:
 * nothing behind it is inert and focus is not trapped. Its own dismissals are
 * off, so `Escape`, a press outside it, a focus that leaves and a swipe all
 * leave it standing; it is drawn exactly as long as `open` says. It moves no
 * focus itself: the editor inside takes the caret, and the owner returns focus
 * when the last edit ends.
 *
 * It docks to the right edge until moved to the left, and is resized by its
 * inner edge, by pointer or by the arrow keys: the edge is a shadcn Resizable
 * handle between the drawer's panel and an empty one that lets presses through
 * to the container. Both are remembered in `storage`, and the width is kept
 * for the next time it opens while it stays mounted. Where the container is
 * narrower than `36rem` it takes the whole width, with no edge to resize and
 * no side to choose.
 *
 * It fills the container less `inset`, which its owner sets to the band the
 * Command Dock occupies, so the Dock covers neither its heading nor its
 * commands at any of the Dock's slots.
 */
export function EditorDrawer({
  open,
  label,
  heading,
  commands,
  children,
  container,
  inset,
  storage,
  className,
  onFrame,
  popupRef,
}: EditorDrawerProps) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = inset ?? {};
  const [store] = useState(() => storeFor(storage));
  const [side, setSide] = useState(() => rememberedSide(store));
  /** The width the next opening starts at: the last one dragged to, else the remembered one. */
  const [width, setWidth] = useState(() => rememberedWidth(store));
  /** Whether the container is too narrow to share: the drawer then takes all of it. */
  const [narrow, setNarrow] = useState(false);
  const panel = useRef<PanelImperativeHandle | null>(null);
  const [panelElement, setPanelElement] = useState<HTMLDivElement | null>(null);
  const listener = useRef(onFrame);
  const reportsFrame = onFrame !== undefined;
  useLayoutEffect(() => {
    listener.current = onFrame;
  }, [onFrame]);
  useLayoutEffect(() => {
    reportDrawerFrame(panelElement, side, listener.current);
  }, [panelElement, side, reportsFrame]);
  useLayoutEffect(
    () => clearDrawerFrameOnUnmount(panelElement, () => listener.current?.(null)),
    [panelElement, reportsFrame],
  );

  useEffect(
    () => watchNarrow(open, container, { left, right }, setNarrow),
    [open, container, left, right],
  );
  const sizes = panelSizes(narrow);

  const move = () => setSide(movedFrom(store, side));

  const remember = (byPerson: boolean): void =>
    setWidth(rememberWidth(store, byPerson, panel.current?.getSize().inPixels, width));

  const clear = (
    <ResizablePanel key="clear" id="clear" minSize={sizes.clearMin} maxSize={sizes.clearMax} />
  );
  const handle = (
    <ResizableHandle
      key="handle"
      withHandle
      aria-label="Resize editor"
      data-base-ui-swipe-ignore=""
      className={cn('pointer-events-auto z-1 -mx-px', narrow && 'hidden')}
      disabled={narrow}
    />
  );
  const editor = (
    <ResizablePanel
      key="editor"
      id="editor"
      panelRef={panel}
      elementRef={setPanelElement}
      defaultSize={width}
      minSize={sizes.editorMin}
      groupResizeBehavior="preserve-pixel-size"
    >
      <DrawerContent
        render={<div ref={popupRef} />}
        role="region"
        aria-label={label}
        initialFocus={false}
        finalFocus={false}
        className={cn(insetBorders({ top, bottom }), className)}
      >
        <DrawerHeader className="border-b border-border">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-chrome-sm font-medium text-foreground">
            {heading}
          </div>
          {!narrow && (
            <Button variant="ghost" size="icon" aria-label={moveLabel(side)} onClick={move}>
              {side === 'right' ? <DockLeftIcon /> : <DockRightIcon />}
            </Button>
          )}
        </DrawerHeader>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        {commands !== undefined && (
          <DrawerFooter className="justify-end border-t border-border">{commands}</DrawerFooter>
        )}
      </DrawerContent>
    </ResizablePanel>
  );

  return (
    <Drawer open={open} modal={false} disablePointerDismissal swipeDirection={side}>
      <DrawerViewport container={container} style={{ top, right, bottom, left }}>
        <ResizablePanelGroup orientation="horizontal" onResized={remember}>
          {inOrder(side, clear, handle, editor)}
        </ResizablePanelGroup>
      </DrawerViewport>
    </Drawer>
  );
}
