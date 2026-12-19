import { type ReactNode, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { titleName } from '@project/core';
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
  EditorPaneSourceEditor,
  EditorPane,
  Kbd,
  KbdGroup,
  ResourceKindIcon,
  SpaceIcon,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type EditorPaneSourceEdit,
  type EditorPaneFrame,
  type SourceEditorPaneStore,
} from '@project/ui';
import {
  CLOSE_EDIT,
  SAVE_EDIT,
  closeEdit,
  discardAsked,
  discardQuestion,
  endEditorPaneEdit,
  focusLost,
  focusReturns,
  focusSelectedEditor,
  selectedEditorIn,
  keepEditorPaneFocus,
  paintedIn,
  askedWhile,
  editorPaneNames,
  namedWithin,
  saveCommand,
  selectTab,
  tabValue,
} from '../source-editor-pane';
import { useSelectedSourceEdit } from '../use-selected-source-edit';
import { useEditorPaneTabClose } from '../use-editor-pane-tab-close';

export interface SourceEditorPaneProps {
  /** Told where the Editor Pane is docked as it mounts, moves and unmounts, for the canvas to pan clear of it. */
  readonly onFrame?: (frame: EditorPaneFrame | null) => void;
  /** The edits the Space's surfaces publish. */
  readonly store: SourceEditorPaneStore;
  /** The Map element, which supplies the document for focus restoration. */
  readonly container: HTMLElement | null;
  readonly children: ReactNode;
}

/**
 * The application's Editor Pane (ADR 0192, ADR 0193): drawn exactly as long
 * as a source edit runs, with a tab naming each edit's Resource, after its
 * kind's glyph, in its Graph's colour, the selected edit's editor, a refused Save above Save, and Save
 * alone at the foot. Each tab's close control, and Delete on the focused tab,
 * is that edit's Cancel, asking first where its draft has changed. Escape in
 * the editor discards nothing. When an edit ends from the Editor Pane, from Save,
 * or with the focus nowhere else, the focus returns to its Resource.
 *
 * The close control is a pointer target alone: a tab list may hold only tabs,
 * so it is hidden from assistive technology and out of the Tab order, and the
 * tab declares Delete in its place.
 */
export function SourceEditorPane({ store, container, children, onFrame }: SourceEditorPaneProps) {
  const edits = useSyncExternalStore(store.subscribe, store.edits, store.edits);
  const selected = useSelectedSourceEdit(edits);
  const [lastName, setLastName] = useState('');
  const { name, region } = editorPaneNames(selected, lastName);
  if (lastName !== name) setLastName(name);
  const [askedId, setAskedId] = useState<string | null>(null);
  const asking = edits.find((edit) => edit.id === askedId) ?? null;
  const popup = useRef<HTMLDivElement | null>(null);
  const tabList = useRef<HTMLDivElement>(null);

  // Return the focus to the Resource of each edit that ended, where it ended
  // from here or the focus was in the Editor Pane or nowhere.
  const editorPaneEdits = useRef(edits);
  const endedFromTab = useRef(false);
  useLayoutEffect(() => {
    const focused = container?.ownerDocument.activeElement ?? null;
    const returning = focusReturns(
      editorPaneEdits.current,
      edits,
      endedFromTab.current,
      focused,
      popup.current,
    );
    const lost = focusLost(editorPaneEdits.current, edits, focused);
    editorPaneEdits.current = edits;
    endedFromTab.current = false;
    for (const edit of returning) edit.returnFocus();
    focusSelectedEditor(lost, popup.current);
  }, [edits, container]);

  // Ends the edit as it is drawn now, not as it was when a question about it
  // opened, so a Save that started meanwhile leaves it running and marks
  // nothing as ended from here.
  const end = (edit: EditorPaneSourceEdit): void =>
    endEditorPaneEdit(store.edits(), edit, () => {
      endedFromTab.current = true;
    });
  const close = (edit: EditorPaneSourceEdit): void =>
    closeEdit(edit, (asked) => setAskedId(asked.id), end);
  useEditorPaneTabClose(tabList, edits, close);
  const save = saveCommand(selected, name);
  return (
    <Tabs
      render={({ children }) => <>{children}</>}
      value={selected?.id ?? null}
      onValueChange={(id) => selectTab(store.edits(), tabValue.parse(id))}
    >
      <EditorPane
        open={selected !== undefined}
        map={children}
        label={region}
        popupRef={popup}
        onFrame={onFrame}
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
                  {edit.within !== undefined && (
                    // Where the Resource is drawn: inside an Open Space
                    // Resource's Map (UI-55). The slash is a mark, so the tab
                    // is named by the two names alone.
                    <>
                      <SpaceIcon />
                      <span className="truncate text-muted-foreground">
                        {titleName(edit.within)}
                      </span>{' '}
                      <span aria-hidden="true" className="text-muted-foreground">
                        /
                      </span>
                    </>
                  )}
                  {edit.kind !== undefined && (
                    // The kind's glyph in the Graph's colour, as a mark: the
                    // tab is named by its words alone.
                    <span className="inline-flex *:text-(--tab-mark)">
                      <ResourceKindIcon kind={edit.kind} decorative />
                    </span>
                  )}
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
                  aria-label={`Close ${namedWithin(edit, edit.name)}`}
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
            onMouseDown={(event) => keepEditorPaneFocus(event.nativeEvent, popup.current)}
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
                Editor Pane's footer clear. */}
            <div className="relative min-h-0 flex-1">
              <EditorPaneSourceEditor {...edit.editor} />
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
      </EditorPane>
      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => setAskedId((id) => askedWhile(id, open))}
      >
        <AlertDialogContent finalFocus={() => selectedEditorIn(popup.current)}>
          <AlertDialogHeader>
            <AlertDialogTitle>{discardQuestion(asking)}</AlertDialogTitle>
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
