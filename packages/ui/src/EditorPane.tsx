import { useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Button } from './Button';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  type PanelImperativeHandle,
} from './components/resizable';
import { DockLeftIcon, DockRightIcon } from './icons';
import {
  clearDrawerFrameOnUnmount,
  editorSplit,
  paneDimension,
  rememberedHeight,
  movedFrom,
  moveLabel,
  rememberedSide,
  rememberedWidth,
  reportDrawerFrame,
  storeFor,
  watchNarrow,
  type EditorDrawerFrame,
  type EditorDrawerStorage,
} from './editor-drawer-layout';
import { cn } from './lib/utils';

export type {
  EditorDrawerFrame,
  EditorDrawerSide,
  EditorDrawerStorage,
} from './editor-drawer-layout';

export interface EditorPaneProps {
  /** Whether an edit is drawn. Only the owner opens and closes the pane. */
  readonly open: boolean;
  /** The region's name, as `Editing ‹Resource name›` for the selected edit. */
  readonly label: string;
  /** What heads the pane: a tab for each open edit, naming its Resource. */
  readonly heading: ReactNode;
  /** The selected edit's commands, drawn at the foot. The pane adds none. */
  readonly commands?: ReactNode;
  /** The editors of the open edits, of which the selected one is shown. */
  readonly children?: ReactNode;
  readonly map: ReactNode;
  /**
   * Where side and width are remembered. Absent, the browser's `localStorage`
   * where the page can reach it; `null` remembers nothing. It is read when the
   * pane mounts: a different store given later is not used.
   */
  readonly storage?: EditorDrawerStorage | null;
  /**
   * Told where the pane is docked as it mounts and moves sides, and `null`
   * once it unmounts, when the edit ends.
   */
  readonly onFrame?: ((frame: EditorDrawerFrame | null) => void) | undefined;
  readonly popupRef?: Ref<HTMLDivElement>;
  readonly className?: string;
}

/** A persistent Map beside the open source edits (ADR 0198). */
export function EditorPane({
  open,
  label,
  heading,
  commands,
  children,
  map: mapContent,
  storage,
  className,
  onFrame,
  popupRef,
}: EditorPaneProps) {
  const id = useId();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [store] = useState(() => storeFor(storage));
  const [side, setSide] = useState(() => rememberedSide(store));
  /** The width the next opening starts at: the last one dragged to, else the remembered one. */
  const [width, setWidth] = useState(() => rememberedWidth(store));
  const [height, setHeight] = useState(() => rememberedHeight(store));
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

  useLayoutEffect(() => watchNarrow(container, setNarrow), [container]);
  const move = () => setSide(movedFrom(store, side));
  const split = editorSplit(open, narrow, side, width, height);
  const remember = (byPerson: boolean) => {
    const setSize = paneDimension(narrow, setWidth, setHeight);
    setSize(split.remember(store, byPerson, panel.current?.getSize().inPixels, split.size));
  };
  return (
    <ResizablePanelGroup
      className={split.className}
      elementRef={setContainer}
      orientation={split.orientation}
      onResized={remember}
    >
      <ResizablePanel id={id + '-map'} minSize={split.mapMinimum} style={{ overflow: 'hidden' }}>
        {mapContent}
      </ResizablePanel>
      {open && (
        <ResizableHandle
          key={split.handleKey}
          withHandle
          aria-label="Resize editor"
          className="z-10"
        />
      )}
      {open && (
        <ResizablePanel
          id={`${id}${split.panelSuffix}`}
          panelRef={panel}
          elementRef={setPanelElement}
          defaultSize={split.size}
          minSize={split.minimum}
          style={{ overflow: 'hidden' }}
          groupResizeBehavior="preserve-pixel-size"
        >
          <div
            ref={popupRef}
            role="region"
            data-side={side}
            aria-label={label}
            className={cn(
              'relative flex size-full min-h-0 min-w-0 flex-col overflow-hidden bg-card text-sm text-card-foreground',
              className,
            )}
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
              <div className="flex min-w-0 flex-1 items-center gap-2 text-chrome-sm font-medium text-foreground">
                {heading}
              </div>
              {!narrow && (
                <Button variant="ghost" size="icon" aria-label={moveLabel(side)} onClick={move}>
                  {side === 'right' ? <DockLeftIcon /> : <DockRightIcon />}
                </Button>
              )}
            </div>
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
            {commands !== undefined && (
              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-2">
                {commands}
              </div>
            )}
          </div>
        </ResizablePanel>
      )}
    </ResizablePanelGroup>
  );
}
