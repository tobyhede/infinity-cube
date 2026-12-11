import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertIcon,
  AlertTitle,
  Button,
  CloseIcon,
  DrawerSourceEditor,
  EditorDrawer,
  Kbd,
  KbdGroup,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type DrawerSourceEdit,
  type EditorDrawerInset,
  type SourceEditorDrawerStore,
} from '@project/ui';
import {
  CLOSE_EDIT,
  SAVE_EDIT,
  closeEdit,
  discardAsked,
  endDrawerEdit,
  focusLost,
  focusReturns,
  focusSelectedEditor,
  selectedEditorIn,
  keepDrawerFocus,
  paintedIn,
  askedWhile,
  drawerNames,
  saveCommand,
  drawnSelection,
  selectedEdit,
  selectTab,
  tabValue,
  type DrawnSelection,
} from '../source-edit-drawer';
import { useDrawerTabClose } from '../use-drawer-tab-close';

export interface SourceEditDrawerProps {
  /** The edits the Space's surfaces publish. */
  readonly store: SourceEditorDrawerStore;
  /** The canvas the drawer floats over. Render the drawer after it in the document. */
  readonly container: HTMLElement | null;
  /** The Command Dock's band, which the drawer stays out of. */
  readonly inset: EditorDrawerInset;
}

/**
 * The application's Editor Drawer (ADR 0192, ADR 0193): drawn exactly as long
 * as a source edit runs, with a tab naming each edit's Resource in its Graph's
 * colour, the selected edit's editor, a refused Save above Save, and Save
 * alone at the foot. Each tab's close control, and Delete on the focused tab,
 * is that edit's Cancel, asking first where its draft has changed. Escape in
 * the editor discards nothing. When an edit ends from the drawer, from Save,
 * or with the focus nowhere else, the focus returns to its Resource.
 *
 * The close control is a pointer target alone: a tab list may hold only tabs,
 * so it is hidden from assistive technology and out of the Tab order, and the
 * tab declares Delete in its place.
 */
export function SourceEditDrawer({ store, container, inset }: SourceEditDrawerProps) {
  const edits = useSyncExternalStore(store.subscribe, store.edits, store.edits);
  // What the drawer drew selected last, so a render in which the surfaces
  // disagree draws the edit the gate chose.
  const [drawn, setDrawn] = useState<DrawnSelection>({ edits: [], id: null });
  const selected = selectedEdit(edits, drawn);
  const nowDrawn = drawnSelection(drawn, edits, selected);
  if (nowDrawn !== drawn) setDrawn(nowDrawn);
  // The region keeps the last edit's name while it slides out.
  const [lastName, setLastName] = useState('');
  const { name, region } = drawerNames(selected, lastName);
  if (lastName !== name) setLastName(name);
  const [askedId, setAskedId] = useState<string | null>(null);
  const asking = edits.find((edit) => edit.id === askedId) ?? null;
  const popup = useRef<HTMLDivElement>(null);
  const tabList = useRef<HTMLDivElement>(null);

  // Return the focus to the Resource of each edit that ended, where it ended
  // from here or the focus was in the drawer or nowhere.
  const drawerEdits = useRef(edits);
  const endedFromTab = useRef(false);
  useLayoutEffect(() => {
    const focused = container?.ownerDocument.activeElement ?? null;
    const returning = focusReturns(
      drawerEdits.current,
      edits,
      endedFromTab.current,
      focused,
      popup.current,
    );
    const lost = focusLost(drawerEdits.current, edits, focused);
    drawerEdits.current = edits;
    endedFromTab.current = false;
    for (const edit of returning) edit.returnFocus();
    focusSelectedEditor(lost, popup.current);
  }, [edits, container]);

  // Ends the edit as it is drawn now, not as it was when a question about it
  // opened, so a Save that started meanwhile leaves it running and marks
  // nothing as ended from here.
  const end = (edit: DrawerSourceEdit): void =>
    endDrawerEdit(store.edits(), edit, () => {
      endedFromTab.current = true;
    });
  const close = (edit: DrawerSourceEdit): void =>
    closeEdit(edit, (asked) => setAskedId(asked.id), end);
  useDrawerTabClose(tabList, edits, close);
  const save = saveCommand(selected, name);
  return (
    <Tabs
      // No element of its own: the drawer's portal keeps its place in the
      // canvas's tab order.
      render={({ children }) => <>{children}</>}
      value={selected?.id ?? null}
      onValueChange={(id) => selectTab(store.edits(), tabValue.parse(id))}
    >
      <EditorDrawer
        open={selected !== undefined}
        container={container}
        inset={inset}
        label={region}
        popupRef={popup}
        className="z-18"
        heading={
          <TabsList
            render={<div ref={tabList} />}
            variant="line"
            aria-label="Edits"
            className="h-8 min-w-0 translate-y-[9px] items-stretch justify-start gap-1 p-0"
          >
            {edits.map((edit) => (
              <div
                key={edit.id}
                role="presentation"
                className="relative flex min-w-0 items-center border-2 border-b-0 border-border bg-muted/60 after:absolute after:inset-x-0 after:-bottom-0.5 after:z-10 after:hidden after:h-0.5 after:bg-card has-[[data-active]]:border-(--tab-mark) has-[[data-active]]:bg-card has-[[data-active]]:after:block"
                style={paintedIn(edit.graphColor)}
              >
                <TabsTrigger
                  value={edit.id}
                  aria-keyshortcuts={CLOSE_EDIT.ariaKeyShortcuts}
                  data-edit-id={edit.id}
                  className="h-full min-w-0 shrink border-0 bg-transparent! pr-1.5 pl-3 text-chrome-sm after:hidden"
                >
                  <span className="truncate">{edit.name}</span>
                  {edit.editor.changed === true && (
                    <span
                      role="img"
                      aria-label="unsaved"
                      className="size-1.5 rounded-full bg-current"
                    />
                  )}
                </TabsTrigger>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Close ${edit.name}`}
                  aria-hidden="true"
                  tabIndex={-1}
                  className="mr-0.5 shrink-0"
                  disabled={edit.editor.saving === true}
                  onClick={() => close(edit)}
                >
                  <CloseIcon />
                </Button>
              </div>
            ))}
          </TabsList>
        }
        commands={
          <Button
            variant="default"
            size="compact"
            aria-label={save.label}
            aria-keyshortcuts={SAVE_EDIT.ariaKeyShortcuts}
            disabled={save.disabled}
            focusableWhenDisabled
            onMouseDown={(event) => keepDrawerFocus(event.nativeEvent, popup.current)}
            onClick={save.run}
          >
            Save
            <KbdGroup className="ml-2" aria-hidden="true">
              <Kbd keyName="modifier" />
              <Kbd>&#8629;</Kbd>
            </KbdGroup>
          </Button>
        }
      >
        {edits.map((edit) => (
          <TabsContent
            key={edit.id}
            value={edit.id}
            // A parked edit's editor stays mounted, hidden, so it keeps its
            // caret for when its tab is selected again (ADR 0193).
            keepMounted
            className="flex min-h-0 flex-1 flex-col"
            style={paintedIn(edit.graphColor)}
          >
            {/* Positioned, so the editor body, which fills the box it is
                placed in, fills this one and leaves the refusal and the
                drawer's footer clear. */}
            <div className="relative min-h-0 flex-1">
              <DrawerSourceEditor {...edit.editor} />
            </div>
            {edit.editor.refusal !== undefined && edit.editor.refusal !== null && (
              <Alert variant="destructive" className="mx-3 mb-3 w-auto shrink-0">
                <AlertIcon />
                <AlertTitle>Save refused</AlertTitle>
                <AlertDescription>{edit.editor.refusal}</AlertDescription>
              </Alert>
            )}
          </TabsContent>
        ))}
      </EditorDrawer>
      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => setAskedId((id) => askedWhile(id, open))}
      >
        <AlertDialogContent finalFocus={() => selectedEditorIn(popup.current)}>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes to {asking?.shortTitle}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its draft has changes that are not saved. Closing the edit discards them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => discardAsked(asking, end)}>
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Tabs>
  );
}
