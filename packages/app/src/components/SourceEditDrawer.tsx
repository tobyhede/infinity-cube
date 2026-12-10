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
  type DrawnSourceEdit,
  type EditorDrawerInset,
  type SourceEditorDrawerStore,
} from '@project/ui';
import {
  answerTabKey,
  askedWhile,
  CLOSE_EDIT,
  closeEdit,
  discardAsked,
  endsOnClose,
  focusReturns,
  paintedIn,
  regionName,
  saveCommand,
  selectedEdit,
} from '../source-edit-drawer';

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
  const selected = selectedEdit(edits);
  // The region keeps the last edit's name while it slides out.
  const [named, setNamed] = useState('Editing');
  const name = regionName(selected, named);
  if (name !== named) setNamed(name);
  const [asking, setAsking] = useState<DrawnSourceEdit | null>(null);

  // Return the focus to the Resource of each edit that ended, where it ended
  // from here or the focus was in the drawer or nowhere.
  const drawn = useRef(edits);
  const endedFromTab = useRef(false);
  useLayoutEffect(() => {
    const focused = container?.ownerDocument.activeElement ?? null;
    const returning = focusReturns(drawn.current, edits, endedFromTab.current, focused);
    drawn.current = edits;
    endedFromTab.current = false;
    for (const edit of returning) edit.returnFocus();
  }, [edits, container]);

  // Ends the edit as it is drawn now, not as it was when a question about it
  // opened, so a Save that started meanwhile leaves it running and marks
  // nothing as ended from here.
  const end = (edit: DrawnSourceEdit): void => {
    const now = store.edits().find(({ id }) => id === edit.id);
    if (!endsOnClose(now)) return;
    endedFromTab.current = true;
    now.editor.onCancel?.();
  };
  const close = (edit: DrawnSourceEdit): void => closeEdit(edit, setAsking, end);
  const save = saveCommand(selected, named);
  return (
    <Tabs
      // No element of its own: the drawer's portal keeps its place in the
      // canvas's tab order.
      render={({ children }) => <>{children}</>}
      value={selected?.id ?? null}
    >
      <EditorDrawer
        open={selected !== undefined}
        container={container}
        inset={inset}
        label={named}
        // Under the Command Dock (20) and the notices (22): both stay above it.
        className="z-18"
        heading={
          <TabsList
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
                  onKeyDown={(event) => answerTabKey(event.nativeEvent, () => close(edit))}
                  className="h-full min-w-0 flex-none border-0 bg-transparent! pr-1.5 pl-3 text-chrome-sm after:hidden"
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
                  className="mr-0.5"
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
            aria-keyshortcuts="Meta+Enter Control+Enter"
            disabled={save.disabled}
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
        onOpenChange={(open) => setAsking((was) => askedWhile(was, open))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes to {asking?.name}?</AlertDialogTitle>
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
