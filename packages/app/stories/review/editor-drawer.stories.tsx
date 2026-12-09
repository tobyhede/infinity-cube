import { lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { Story } from '@ladle/react';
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
  EditIcon,
  EditorDrawer,
  type EditorDrawerInset,
  graphPaint,
  Kbd,
  KbdGroup,
  MapIcon,
  MarkdownIcon,
  PlusIcon,
  SearchIcon,
  SpaceIcon,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Toolbar,
  ToolbarButton,
} from '@project/ui';
import { MountedEditsNotice } from '#components/ShellNotice';
import { CommandDockFixture, type DockScenario } from '../support/CommandDockFixture';

/**
 * The Editor Drawer (ADR 0192, issue #714) as `@project/ui` ships it, staged
 * here while its layout is settled. Every edit stands behind a tab, one edit
 * included, as ADR 0193 has it: the tab closes its edit, asking
 * first where the draft has changed, Save is the one command at the foot, and
 * Escape discards nothing. The application does not mount the drawer yet, so
 * everything around it is a stand-in: the canvas, its Resources and the
 * Command Dock are drawn by this story, and the notice is the production one
 * in the shell's own slot.
 */
export default { title: 'Review/Editor Drawer' };

const MarkdownSourceEditor = lazy(async () => {
  const module = await import('@project/ui/MarkdownSourceEditor');
  return { default: module.MarkdownSourceEditor };
});

const SOURCE = `# Field notes

The canvas is a surface for arranging ideas. Serious editing belongs in an
editor, so the source of a Markdown or Mermaid Resource is edited here.

## What stays on the canvas

- The Resource, drawn as the Map stores it
- Its neighbours, where they are
- Its toolbar

## What the drawer holds

1. A tab for each edit that is open
2. Save, for the edit that is selected
3. Nothing else
`;

/** Graph colours from the palette a Space offers, for the Resources these scenes edit. */
const BLUE = '#1f77b4';
const GREEN = '#2ca02c';
const PURPLE = '#9467bd';

type FrameStyle = CSSProperties & { readonly '--markdown-source-focus-outline': string };
/** A tab's border colour, read by its classes as `--tab-mark`. */
type TabStyle = CSSProperties & { readonly '--tab-mark': string };
/** A Graph's colour, read by the canvas's classes as `--graph`. */
type GraphStyle = CSSProperties & { readonly '--graph': string };

const tabMarkIn = (color: string): TabStyle => ({ '--tab-mark': graphPaint(color) });
const graphIn = (color: string): GraphStyle => ({ '--graph': graphPaint(color) });

/**
 * The editor's frame in the colour of the edited Resource's Graph, in place of
 * the focus ring's own: the frame then says which Resource the caret is in.
 * Which Graph is decided as it is for Edges: the Active Graph where the
 * Resource is on it, or else the first Graph of the Map that it is on, and the
 * focus ring's own colour where it is on none.
 */
const frameIn = (color: string): FrameStyle => ({
  '--markdown-source-focus-outline': `2px solid ${graphPaint(color)}`,
});

/** The canvas left showing between the Command Dock and the drawer. */
const DOCK_GAP = 8;

/**
 * The band the Command Dock occupies in `container`, on the edge its
 * `data-edge` names, as the inset the drawer stays out of. Proposed for #717,
 * where the application will hand the drawer the same band from the Dock's
 * own placement; here it is measured from whatever `selector` finds.
 */
function useDockInset(container: HTMLElement | null, selector: string): EditorDrawerInset {
  const [inset, setInset] = useState<EditorDrawerInset>({});
  useEffect(() => {
    if (container === null) return;
    const measure = () => {
      const dock = container.querySelector<HTMLElement>(selector);
      // No Dock, no band: the drawer is not kept clear of one that has gone.
      if (dock === null) {
        setInset((previous) => (Object.keys(previous).length === 0 ? previous : {}));
        return;
      }
      const [over, drawn] = [container.getBoundingClientRect(), dock.getBoundingClientRect()];
      const band = (size: number) => Math.max(0, Math.round(size) + DOCK_GAP);
      const next: EditorDrawerInset = (() => {
        switch (dock.dataset['edge']) {
          case 'top':
            return { top: band(drawn.bottom - over.top) };
          case 'bottom':
            return { bottom: band(over.bottom - drawn.top) };
          case 'left':
            return { left: band(drawn.right - over.left) };
          case 'right':
            return { right: band(over.right - drawn.left) };
          case undefined:
          default:
            return {};
        }
      })();
      setInset((previous) =>
        previous.top === next.top &&
        previous.right === next.right &&
        previous.bottom === next.bottom &&
        previous.left === next.left
          ? previous
          : next,
      );
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(container);
    const changed = new MutationObserver(measure);
    changed.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-edge'],
    });
    // The Dock slides to a new slot, so its place is read again once it stops.
    container.addEventListener('transitionend', measure);
    return () => {
      resized.disconnect();
      changed.disconnect();
      container.removeEventListener('transitionend', measure);
    };
  }, [container, selector]);
  return inset;
}

/** A stand-in for a Resource on the canvas, to judge what the drawer covers. */
const Specimen = ({
  name,
  className,
  onPress,
}: {
  readonly name: string;
  readonly className: string;
  readonly onPress: (name: string) => void;
}) => (
  <button
    type="button"
    className={`absolute h-24 w-44 cursor-pointer border border-border bg-card p-3 text-left text-chrome-sm text-card-foreground ${className}`}
    onClick={() => onPress(name)}
  >
    {name}
  </button>
);

/** One edit the drawer holds: a Resource, its Graph's colour and its source. */
interface SceneEdit {
  readonly name: string;
  readonly color: string;
  readonly source: string;
  /** The Open Space Resource whose Map draws the Resource, where one does (#719). */
  readonly within?: string;
}

const FIELD_NOTES: SceneEdit = { name: 'Field notes', color: BLUE, source: SOURCE };

const SEVERAL_EDITS: readonly SceneEdit[] = [
  FIELD_NOTES,
  {
    name: 'Reading list',
    color: GREEN,
    source: '# Reading list\n\n- A Pattern Language\n- The Design of Everyday Things\n',
  },
  {
    name: 'Request flow',
    color: PURPLE,
    source: 'flowchart LR\n  Browser --> Host\n  Host --> Repository\n',
  },
];

/** A draft of the Reading list that differs from what is stored, to show a changed tab. */
const CHANGED = {
  'Reading list':
    '# Reading list\n\n- A Pattern Language\n- The Design of Everyday Things\n- How Buildings Learn\n',
};

/**
 * The edits a scene's drawer holds and what its commands do to them, standing
 * in for the host: which are open, which is selected, each one's draft and
 * what was last saved, and the edit whose close is waiting on an answer.
 */
function useEdits(initial: readonly SceneEdit[], changed: Readonly<Record<string, string>> = {}) {
  const [open, setOpen] = useState(initial);
  const [selected, setSelected] = useState(initial[0]?.name ?? '');
  const [drafts, setDrafts] = useState(changed);
  const [saved, setSaved] = useState<Readonly<Record<string, string>>>({});
  const [asking, setAsking] = useState<string | null>(null);
  const stored = (edit: SceneEdit): string => saved[edit.name] ?? edit.source;
  const draft = (edit: SceneEdit): string => drafts[edit.name] ?? stored(edit);
  const isChanged = (edit: SceneEdit): boolean => draft(edit) !== stored(edit);
  /** End an edit: its tab goes, and the tab beside it is selected. */
  const end = (name: string): void => {
    const at = open.findIndex((edit) => edit.name === name);
    const left = open.filter((edit) => edit.name !== name);
    setOpen(left);
    setDrafts(({ [name]: _, ...kept }) => kept);
    if (name === selected) setSelected((left[at] ?? left[at - 1])?.name ?? '');
  };
  return {
    open,
    selected,
    asking,
    draft,
    isChanged,
    select: setSelected,
    write: (name: string, value: string): void => setDrafts({ ...drafts, [name]: value }),
    /** Save stores the selected draft and ends its edit. */
    save: (): void => {
      const edit = open.find((each) => each.name === selected);
      if (edit === undefined) return;
      setSaved({ ...saved, [edit.name]: draft(edit) });
      end(edit.name);
    },
    /** Close ends an edit at once where nothing changed, and asks first where it did. */
    close: (edit: SceneEdit): void => {
      if (isChanged(edit)) setAsking(edit.name);
      else end(edit.name);
    },
    answer: (discard: boolean): void => {
      if (discard && asking !== null) end(asking);
      setAsking(null);
    },
    reopen: (): void => {
      setOpen(initial);
      setSelected(initial[0]?.name ?? '');
    },
  };
}

/**
 * The drawer and its edits. Each edit is a tab: a bordered box standing on the
 * editor's frame, with its Graph's colour on its glyph, a dot where its draft
 * has changed, and a control that closes it. The selected tab's border is its
 * Graph's colour and is open at the foot, where it runs into the frame, which
 * takes the same colour: the tab and the editor read as one outlined shape,
 * and changing tab changes its colour.
 *
 * The drawer is drawn through a portal, outside the `Tabs` element, so the
 * list and its tabs carry the horizontal layout themselves in place of the
 * group styles. A tab and its close control are two buttons side by side in
 * one box, since a button cannot hold another. A tab list may hold only tabs,
 * so the box is presentational and the close control is a pointer target
 * alone: it is hidden from assistive technology and out of the Tab order, and
 * Delete on a focused tab closes its edit in its place.
 */
function EditsDrawer({
  edits,
  container,
  inset,
  refused = false,
}: {
  readonly edits: ReturnType<typeof useEdits>;
  readonly container: HTMLElement | null;
  readonly inset: EditorDrawerInset;
  /** Whether the selected edit's last Save was refused, which the drawer shows above Save. */
  readonly refused?: boolean;
}) {
  // The region keeps the last selected edit's name while it slides out, rather
  // than being named after no edit once the last one ends.
  const [named, setNamed] = useState(edits.selected);
  if (edits.selected !== '' && edits.selected !== named) setNamed(edits.selected);
  return (
    <Tabs
      // No element of its own: the drawer's portal keeps its place in the canvas's tab order.
      render={({ children }) => <>{children}</>}
      value={edits.selected}
      onValueChange={(value) => {
        // Parsed against the open edits rather than trusted: each tab's value
        // is the name of the edit it draws.
        const edit = edits.open.find((each) => each.name === value);
        if (edit !== undefined) edits.select(edit.name);
      }}
    >
      <EditorDrawer
        open={edits.open.length > 0}
        container={container}
        inset={inset}
        label={`Editing ${named}`}
        className="z-18"
        heading={
          <TabsList
            variant="line"
            aria-label="Edits"
            className="h-8 min-w-0 translate-y-[9px] items-stretch justify-start gap-1 p-0"
          >
            {edits.open.map((edit) => (
              <div
                key={edit.name}
                role="presentation"
                className="relative flex min-w-0 items-center border-2 border-b-0 border-border bg-muted/60 after:absolute after:inset-x-0 after:-bottom-0.5 after:z-10 after:hidden after:h-0.5 after:bg-card has-[[data-active]]:border-(--tab-mark) has-[[data-active]]:bg-card has-[[data-active]]:after:block"
                style={tabMarkIn(edit.color)}
              >
                <TabsTrigger
                  value={edit.name}
                  aria-keyshortcuts="Delete"
                  onKeyDown={(event) => {
                    if (event.key === 'Delete') edits.close(edit);
                  }}
                  className="h-full min-w-0 flex-none border-0 bg-transparent! pr-1.5 pl-3 text-chrome-sm after:hidden"
                >
                  {edit.within !== undefined && (
                    <>
                      <SpaceIcon />
                      <span className="truncate text-muted-foreground">{edit.within}</span>
                      <span aria-hidden="true" className="text-muted-foreground">
                        /
                      </span>
                    </>
                  )}
                  <span className="inline-flex text-(--tab-mark)">
                    <MarkdownIcon />
                  </span>
                  <span className="truncate">{edit.name}</span>
                  {edits.isChanged(edit) && (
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
                  onClick={() => edits.close(edit)}
                >
                  <CloseIcon />
                </Button>
              </div>
            ))}
          </TabsList>
        }
        commands={<EditCommands onSave={edits.save} />}
      >
        {edits.open.map((edit) => (
          // Kept mounted while parked, so its editor keeps the caret, selection,
          // scroll and undo history that ADR 0193 keeps with a parked draft;
          // Base UI hides the panel while its tab is not selected.
          <TabsContent
            key={edit.name}
            value={edit.name}
            keepMounted
            className="flex min-h-0 flex-col"
          >
            <Editor
              name={edit.name}
              color={edit.color}
              selected={edit.name === edits.selected}
              value={edits.draft(edit)}
              onValueChange={(value) => edits.write(edit.name, value)}
              onSave={edits.save}
            />
            {refused && edit.name === edits.selected && <SaveRefused name={edit.name} />}
          </TabsContent>
        ))}
      </EditorDrawer>
      <AlertDialog
        open={edits.asking !== null}
        onOpenChange={(next) => {
          if (!next) edits.answer(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes to {edits.asking}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its draft has changes that are not saved. Closing the edit discards them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => edits.answer(true)}>
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Tabs>
  );
}

/**
 * The drawer over a canvas-sized container, with what must stay above it: a
 * notice and the Command Dock.
 */
function Scene({
  frame,
  noticed = true,
  open = [FIELD_NOTES],
  changed,
  refused = false,
  canvas,
}: {
  readonly frame: string;
  readonly noticed?: boolean;
  /** The edits the drawer holds; the one edit of Field notes unless a scene asks otherwise. */
  readonly open?: readonly SceneEdit[];
  /** Drafts that already differ from what is stored, by Resource name. */
  readonly changed?: Readonly<Record<string, string>>;
  /** Whether the selected edit's last Save was refused. */
  readonly refused?: boolean;
  /** Resources drawn on the canvas in place of the default specimens. */
  readonly canvas?: (onPress: (name: string) => void) => ReactNode;
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const edits = useEdits(open, changed);
  const [notice, setNotice] = useState(noticed);
  const [pressed, setPressed] = useState('nothing yet');
  const inset = useDockInset(container, '[aria-label="Command Dock"]');
  return (
    <>
      <div
        ref={setContainer}
        data-testid="canvas"
        className={`relative overflow-hidden border border-border bg-background bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[20px_20px] ${frame}`}
      >
        {canvas === undefined ? (
          <>
            <Specimen name="Field notes" className="top-16 left-10" onPress={setPressed} />
            <Specimen name="Reading list" className="top-52 left-64" onPress={setPressed} />
            <Specimen name="Under the drawer" className="top-28 right-24" onPress={setPressed} />
          </>
        ) : (
          canvas(setPressed)
        )}
        <p className="absolute bottom-3 left-3 m-0 text-chrome-xs text-muted-foreground">
          Last pressed on the canvas: <output aria-label="Last pressed">{pressed}</output>
        </p>

        {edits.open.length === 0 && (
          <Button className="absolute top-3 left-3" onClick={edits.reopen}>
            Edit Resource Field notes
          </Button>
        )}

        {notice && (
          <div className="shell__notice">
            <MountedEditsNotice onDismiss={() => setNotice(false)} />
          </div>
        )}

        <Toolbar
          aria-label="Command Dock"
          data-edge="bottom"
          className="shadow-chrome-elevated absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 gap-1 border border-border bg-card p-1"
        >
          <ToolbarButton aria-label="Maps">
            <MapIcon />
          </ToolbarButton>
          <ToolbarButton aria-label="Resources">
            <SearchIcon />
          </ToolbarButton>
          <ToolbarButton aria-label="Create Resource">
            <PlusIcon />
          </ToolbarButton>
        </Toolbar>
      </div>
      {/* After the canvas in the document, so Tab leaves the drawer forwards (see `EditorDrawer`). */}
      <EditsDrawer edits={edits} container={container} inset={inset} refused={refused} />
    </>
  );
}

/**
 * A refused Save, shown in the drawer beside the command it answers, with the
 * draft and caret kept (ADR 0192). Proposed for #717.
 */
const SaveRefused = ({ name }: { readonly name: string }) => (
  <Alert variant="destructive" className="mx-3 mb-3 w-auto shrink-0">
    <AlertIcon />
    <AlertTitle>Save refused</AlertTitle>
    <AlertDescription>
      {name} changed elsewhere while you edited. Your draft is kept: copy what you need, then close
      this edit and edit again.
    </AlertDescription>
  </Alert>
);

/**
 * The one command at the foot: Save, a button that carries its own key, so
 * there is no separate hint line. An edit is left by closing its tab.
 */
const EditCommands = ({ onSave }: { readonly onSave: () => void }) => (
  <Button
    variant="default"
    size="compact"
    aria-keyshortcuts="Meta+Enter Control+Enter"
    onClick={onSave}
  >
    Save
    <KbdGroup className="ml-2">
      <Kbd keyName="modifier" />
      <Kbd>&#8629;</Kbd>
    </KbdGroup>
  </Button>
);

/**
 * The source editor with the one key the edit owns, as the host hands it on:
 * `Mod-Enter` saves. Escape is left alone and discards nothing.
 */
const Editor = ({
  name,
  color,
  selected,
  value,
  onValueChange,
  onSave,
}: {
  /** The Resource whose source this is. */
  readonly name: string;
  /** The colour of that Resource's Graph, which the editor's frame is drawn in. */
  readonly color: string;
  /** Whether this edit's tab is selected; a parked edit stays mounted, hidden. */
  readonly selected: boolean;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly onSave: () => void;
}): ReactNode => {
  // The caret goes to the editor each time its edit is selected, landing where
  // it was left, since a parked editor stays mounted.
  const [handle, setHandle] = useState<{ focus(): void } | null>(null);
  useEffect(() => {
    if (selected) handle?.focus();
  }, [handle, selected]);
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      style={frameIn(color)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
        onSave();
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <Suspense fallback={null}>
        <MarkdownSourceEditor
          ref={setHandle}
          className="min-h-0 flex-1"
          value={value}
          ariaLabel={`Source of ${name}`}
          onValueChange={onValueChange}
        />
      </Suspense>
    </div>
  );
};

/** At desktop width: docked to an edge, resizable, over a canvas that stays usable. */
export const Desktop: Story = () => <Scene frame="h-screen w-full" />;
Desktop.meta = { iframed: true };

/**
 * At phone width: the whole width of the canvas, with no edge to resize and no
 * side to choose, ending above the Dock so Save stays in reach.
 */
export const Phone: Story = () => <Scene frame="h-[844px] w-[390px]" noticed={false} />;
Phone.meta = { iframed: true };

/**
 * As ADR 0193 decides: several edits behind tabs, each tab and the editor's
 * frame in its Resource's Graph colour, and one draft already changed.
 */
export const Tabbed: Story = () => (
  <Scene frame="h-screen w-full" noticed={false} open={SEVERAL_EDITS} changed={CHANGED} />
);
Tabbed.meta = { iframed: true };

/* -------------------------------------------------------------------------- */
/* Scenes for the rest of #712, to design before they are built                */
/* -------------------------------------------------------------------------- */

/**
 * The drawer over the real Application: its canvas, its Command Dock and its
 * notices, from the Command Dock catalogue's fixture. The drawer floats over
 * the shell's main area, where #717 will mount it; nothing here holds a
 * Claim, so the Resource under it is not being edited.
 */
function InApplication({ scenario }: { readonly scenario: DockScenario }) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const edits = useEdits([FIELD_NOTES]);
  const inset = useDockInset(container, '.command-dock');
  useEffect(() => {
    const find = () => {
      // Every open Space draws a shell; the one on screen is the only one with width.
      const main = [...document.querySelectorAll<HTMLElement>('.shell__main')].find(
        (each) => each.clientWidth > 0 && each.querySelector('.react-flow') !== null,
      );
      if (main !== undefined) setContainer(main);
      return main !== undefined;
    };
    if (find()) return;
    const observer = new MutationObserver(() => {
      if (find()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <CommandDockFixture scenario={scenario} />
      <EditsDrawer edits={edits} container={container} inset={inset} />
    </>
  );
}

/**
 * #717: the drawer in the Application, with the Space's real notice and Dock
 * where they fall. The drawer stays out of the Dock's band, so its tabs start
 * below a top Dock. Judge the notice over the tabs.
 */
export const InTheApplication: Story = () => <InApplication scenario="mounted" />;
InTheApplication.meta = { iframed: true };

/**
 * #716: leaving the Map held while the edit runs. Stand-in: the Dock's held
 * state today is an Image replacement's, which also holds Graph names; a source
 * edit holds the Map, Space and Open Spaces menus and leaves Graphs live.
 */
export const HeldMap: Story = () => <InApplication scenario="replacing" />;
HeldMap.meta = { iframed: true };

/** #717: a refused Save, shown in the drawer above Save, keeping the draft. */
export const RefusedSave: Story = () => <Scene frame="h-screen w-full" noticed={false} refused />;
RefusedSave.meta = { iframed: true };

/**
 * #718: where the camera leaves the edited Resource. It pans the least distance
 * that puts the Resource and its toolbar clear of the drawer, so they end at
 * the drawer's inner edge with a margin, drawn as stored and selected.
 */
export const CameraClearance: Story = () => (
  <Scene
    frame="h-screen w-full"
    noticed={false}
    canvas={(onPress) => (
      <>
        <Specimen name="Reading list" className="top-52 left-24" onPress={onPress} />
        <div
          className="absolute top-40 right-[calc(min(520px,100%-64px)+24px)] flex flex-col items-end gap-1"
          style={graphIn(BLUE)}
        >
          <Toolbar
            aria-label="Field notes commands"
            className="shadow-chrome-elevated flex gap-1 border border-border bg-card p-1"
          >
            <ToolbarButton aria-label="Edit Field notes" aria-pressed>
              <EditIcon />
            </ToolbarButton>
          </Toolbar>
          <Specimen
            name="Field notes"
            className="relative ring-2 ring-(--graph) ring-offset-2 ring-offset-background"
            onPress={onPress}
          />
        </div>
      </>
    )}
  />
);
CameraClearance.meta = { iframed: true };

/**
 * #719: a Resource inside an Open Space Resource's Map. Its tab names where it
 * lives, so the author can tell it from a Resource of the same name on the
 * outer Map.
 */
export const Nested: Story = () => (
  <Scene
    frame="h-screen w-full"
    noticed={false}
    open={[{ ...FIELD_NOTES, within: 'Architecture' }]}
  />
);
Nested.meta = { iframed: true };
