import type { ResumeEditCommands } from '@project/resource-api/view/host';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ComponentType } from 'react';
import type { ResourceKind } from '@project/core';
import type { SourceEditorProps } from '@project/resource-api/view';

/**
 * Where the Map surface draws source editors when the application mounts an
 * Editor Pane (ADR 0192): a store each surface's editor outlet publishes its
 * running edit to, and the Editor Pane reads back. The Editor Pane is the only place a
 * source edit is drawn: a surface with no store around it draws no editor
 * (`NoSourceEditor`), since ADR 0192 offers no editing in place.
 */

/** The Resource an edit drawn elsewhere names. */
export interface NamedResource {
  readonly resourceId?: string | undefined;
  /** The Resource's Title as a name. */
  readonly name: string;
  /** The Resource's Title shortened to one line. */
  readonly shortTitle: string;
  /** The colour of the Graph the surface draws the Resource in, if any. */
  readonly graphColor?: string | undefined;
  /** The Resource's kind, whose glyph its edit's tab draws. */
  readonly kind?: ResourceKind | undefined;
  /**
   * The Title of the Open Space Resource whose Map draws the Resource, where one
   * does (ADR 0112), so its edit reads apart from one of a Resource of the
   * same name on the outer Map.
   */
  readonly within?: string | undefined;
  /** Put the focus back on the Resource on the canvas. */
  readonly returnFocus: () => void;
}

/**
 * Whether a surface's drawing holds the Claim (ADR 0193): `selected` where it
 * does, `parked` where its edit waits behind its tab, and `unsaid` where the
 * host says nothing of who holds a Claim, so its one edit is drawn selected.
 */
export type DrawnClaim = 'selected' | 'parked' | 'unsaid';

/** The Resource a surface draws, and where its edit stands. */
export interface DrawnResource extends NamedResource {
  readonly claim: DrawnClaim;
  /** Select the surface's parked edit, parking the selected one (ADR 0193). */
  readonly select?: (() => void) | undefined;
}

/** One running source edit, as the Editor Pane draws it. */
export interface EditorPaneSourceEdit extends NamedResource {
  /** Stable for the edit's life, to key what is drawn for it. */
  readonly id: string;
  /** What the edit hands its host's editor. */
  readonly editor: SourceEditorProps;
  /** Whether this edit holds the Claim: the Editor Pane's selected tab (ADR 0193). */
  readonly selected: boolean;
  /** Select this edit, parking the selected one. */
  readonly select: () => void;
}

export interface SourceEditorPaneStore {
  readonly publish: (source: symbol, edit: Omit<EditorPaneSourceEdit, 'id'>) => void;
  readonly withdraw: (source: symbol) => void;
  /** The running edits, in the order they were first published; the same value until one changes. */
  readonly edits: () => readonly EditorPaneSourceEdit[];
  /** Resource and edit ids for resume commands. Typing and tab selection preserve this snapshot. */
  readonly editTargets: () => readonly Pick<EditorPaneSourceEdit, 'resourceId' | 'id'>[];
  readonly subscribe: (listener: () => void) => () => void;
}

/** Every field of what an edit hands its editor, so a publish that changes none is no change. */
const EDITOR_FIELDS = {
  value: true,
  onValueChange: true,
  ariaLabel: true,
  autoFocus: true,
  onSave: true,
  onCancel: true,
  name: true,
  changed: true,
  saving: true,
  refusal: true,
  className: true,
} satisfies Record<keyof SourceEditorProps, true>;

function sameEditor(a: SourceEditorProps, b: SourceEditorProps): boolean {
  let field: keyof SourceEditorProps;
  for (field in EDITOR_FIELDS) {
    if (a[field] !== b[field]) return false;
  }
  return true;
}

/** A store for the source edits a Space's surfaces draw in its Editor Pane. */
export function createSourceEditorPaneStore(): SourceEditorPaneStore {
  const published = new Map<symbol, EditorPaneSourceEdit>();
  const listeners = new Set<() => void>();
  let snapshot: readonly EditorPaneSourceEdit[] = [];
  let minted = 0;
  let targets: readonly Pick<EditorPaneSourceEdit, 'resourceId' | 'id'>[] = [];
  const changed = (targetsChanged: boolean) => {
    snapshot = [...published.values()];
    if (targetsChanged) targets = snapshot.map(({ resourceId, id }) => ({ resourceId, id }));
    for (const listener of [...listeners]) listener();
  };
  return {
    publish: (source, edit) => {
      const was = published.get(source);
      if (
        was?.name === edit.name &&
        was.resourceId === edit.resourceId &&
        was.shortTitle === edit.shortTitle &&
        was.graphColor === edit.graphColor &&
        was.kind === edit.kind &&
        was.within === edit.within &&
        was.returnFocus === edit.returnFocus &&
        was.selected === edit.selected &&
        was.select === edit.select &&
        sameEditor(was.editor, edit.editor)
      )
        return;
      published.set(source, { ...edit, id: was?.id ?? `source-edit-${String((minted += 1))}` });
      changed(was === undefined || was.resourceId !== edit.resourceId);
    },
    withdraw: (source) => {
      if (!published.delete(source)) return;
      changed(true);
    },
    edits: () => snapshot,
    editTargets: () => targets,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const SourceEditorPaneContext = createContext<SourceEditorPaneStore | null>(null);
const ResumeEditContext = createContext<ResumeEditCommands | undefined>(undefined);
const DrawnResourceContext = createContext<DrawnResource | null>(null);

/** Draw the source editors of every surface inside this in the Editor Pane that reads `store`. */
export function SourceEditorPaneProvider({
  store,
  resume,
  children,
}: {
  readonly store: SourceEditorPaneStore;
  readonly resume?: ResumeEditCommands | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <SourceEditorPaneContext.Provider value={store}>
      <ResumeEditContext.Provider value={resume}>{children}</ResumeEditContext.Provider>
    </SourceEditorPaneContext.Provider>
  );
}

/** The open edits an authoring Map drawing can return to through its host. */
export const useEditorPaneResumeCommands = () => useContext(ResumeEditContext);

/** The Editor Pane store the surfaces inside publish to, or `null` where they draw no source editor. */
export const useSourceEditorPane = (): SourceEditorPaneStore | null =>
  useContext(SourceEditorPaneContext);

/** Name the Resource a surface draws, for an edit its outlet publishes. */
export function DrawnResourceProvider({
  resource,
  children,
}: {
  readonly resource: DrawnResource;
  readonly children?: ReactNode;
}) {
  return <DrawnResourceContext.Provider value={resource}>{children}</DrawnResourceContext.Provider>;
}

/**
 * The editor outlet's editor where an Editor Pane store is provided: it draws
 * nothing in the Resource, and publishes the edit, with the Resource it
 * edits, for as long as it is drawn.
 */
export function EditorPaneOutletEditor(props: SourceEditorProps) {
  const store = useSourceEditorPane();
  const resource = useContext(DrawnResourceContext);
  const [source] = useState(() => Symbol('Editor Pane source edit'));
  // The surface's focus return may change every render; the Editor Pane calls the latest.
  const latestReturn = useRef(resource?.returnFocus);
  const [returnFocus] = useState(() => () => latestReturn.current?.());
  const latestSelect = useRef(resource?.select);
  const [select] = useState(() => () => latestSelect.current?.());
  const selected = resource?.claim !== 'parked';
  useLayoutEffect(() => {
    latestReturn.current = resource?.returnFocus;
    latestSelect.current = resource?.select;
    store?.publish(source, {
      name: resource?.name ?? props.name ?? '',
      resourceId: resource?.resourceId,
      shortTitle: resource?.shortTitle ?? props.name ?? '',
      graphColor: resource?.graphColor,
      kind: resource?.kind,
      within: resource?.within,
      returnFocus,
      selected,
      select,
      // The caret goes to the selected edit alone: a parked edit keeps its
      // caret for when it is selected again (ADR 0193).
      editor: { ...props, autoFocus: props.autoFocus === true && selected },
    });
  });
  useLayoutEffect(() => () => store?.withdraw(source), [store, source]);
  return null;
}

/**
 * The editor outlet of a surface that draws no source editor: one with no
 * Editor Pane around it, and the Stage's and the Notes window's, which never
 * begin an edit. It draws nothing.
 */
export const NoSourceEditor: ComponentType<SourceEditorProps> = () => null;

/**
 * The editor a surface's outlet draws: published to the Editor Pane where a store
 * is provided, and nothing where none is.
 */
export const outletEditorFor = (
  store: SourceEditorPaneStore | null,
): ComponentType<SourceEditorProps> => (store === null ? NoSourceEditor : EditorPaneOutletEditor);
