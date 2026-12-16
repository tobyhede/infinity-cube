import type { PluginOperations } from './plugin-catalog';
import { createSourceTabs } from './source-tabs';
import type { ResourceHost, ResumeEditCommands } from '@project/resource-api/view/host';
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
 * Editor Drawer (ADR 0192): a store each surface's editor outlet publishes its
 * running edit to, and the drawer reads back. The drawer is the only place a
 * source edit is drawn: a surface with no store around it draws no editor
 * (`NoSourceEditor`), since ADR 0192 offers no editing in place.
 */

/** The Resource an edit drawn elsewhere names. */
export interface NamedResource {
  readonly resourceId?: string | undefined;
  readonly nodeId?: string | undefined;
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

/** One running source edit, as the drawer draws it. */
export interface DrawerSourceEdit extends NamedResource {
  readonly rename?: (name: string, shortTitle: string) => void;
  /** Stable for the edit's life, to key what is drawn for it. */
  readonly id: string;
  /** What the edit hands its host's editor. */
  readonly editor: SourceEditorProps;
  /** Whether this edit is selected in the Editor Drawer (ADR 0198). */
  readonly selected: boolean;
  /** Select this edit, parking the selected one. */
  readonly select: () => void;
}

export interface SourceEditorDrawerStore {
  readonly registerTitleCompletion: (complete: () => boolean) => () => void;
  readonly completeTitle: () => boolean;
  readonly openTab: ReturnType<typeof createSourceTabs>;
  readonly publish: (source: symbol, edit: Omit<DrawerSourceEdit, 'id'>) => void;
  readonly withdraw: (source: symbol) => void;
  /**
   * End every edit of these Resources and discard its draft, as accepting a
   * stored replacement of their Space does (ADR 0198): an ended edit
   * publishes nothing more.
   */
  readonly end: (resourceIds: ReadonlySet<string>) => void;
  /** The running edits, in the order they were first published; the same value until one changes. */
  readonly edits: () => readonly DrawerSourceEdit[];
  /** Resource and edit ids for resume commands. Typing and tab selection preserve this snapshot. */
  readonly editTargets: () => readonly Pick<DrawerSourceEdit, 'resourceId' | 'id'>[];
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

/** A store for the source edits a Space's surfaces draw in its Editor Drawer. */
export function createSourceEditorDrawerStore(): SourceEditorDrawerStore {
  const published = new Map<symbol, DrawerSourceEdit>();
  const ended = new WeakSet<symbol>();
  const listeners = new Set<() => void>();
  let snapshot: readonly DrawerSourceEdit[] = [];
  let minted = 0;
  let completeTitle: (() => boolean) | undefined;
  let selected: symbol | undefined;
  let targets: readonly Pick<DrawerSourceEdit, 'resourceId' | 'id'>[] = [];
  const changed = (targetsChanged: boolean) => {
    snapshot = [...published].map(([source, edit]) => ({
      ...edit,
      selected: selected === source,
      select: () => select(source),
      editor: {
        ...edit.editor,
        autoFocus: selected === source && edit.editor.autoFocus === true,
        onSave:
          edit.editor.onSave &&
          (() => {
            if (selected === source) published.get(source)?.editor.onSave?.();
          }),
      },
    }));
    if (targetsChanged) targets = snapshot.map(({ resourceId, id }) => ({ resourceId, id }));
    for (const listener of [...listeners]) listener();
  };
  const select = (source: symbol) => {
    const edit = published.get(source);
    if (edit === undefined) return;
    edit.select();
    // A parked drawing publishes its selection when its host admits the Claim.
    if (published.get(source)?.selected && selected !== source) {
      selected = source;
      changed(false);
    }
  };
  const operations: Pick<SourceEditorDrawerStore, 'publish' | 'withdraw'> = {
    publish: (source, edit) => {
      if (ended.has(source)) return;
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
      if (edit.selected && !was?.selected) selected = source;
      if (!edit.selected && selected === source) selected = undefined;
      published.set(source, { ...edit, id: was?.id ?? `source-edit-${String((minted += 1))}` });
      changed(was === undefined || was.resourceId !== edit.resourceId);
    },
    withdraw: (source) => {
      const order = [...published.keys()];
      if (!published.delete(source)) return;
      if (selected === source) {
        selected = undefined;
        const index = order.indexOf(source);
        const beside = order[index + 1] ?? order[index - 1];
        if (beside !== undefined) {
          const adjacent = published.get(beside);
          if (adjacent?.selected) selected = beside;
          else adjacent?.select();
        }
      }
      changed(true);
    },
  };
  return {
    ...operations,
    completeTitle: () => completeTitle?.() ?? true,
    registerTitleCompletion: (complete) => {
      completeTitle = complete;
      return () => {
        if (completeTitle === complete) completeTitle = undefined;
      };
    },
    openTab: createSourceTabs(operations),
    end: (resourceIds) => {
      for (const [source, edit] of [...published]) {
        if (edit.resourceId === undefined || !resourceIds.has(edit.resourceId)) continue;
        ended.add(source);
        operations.withdraw(source);
      }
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

const SourceEditorDrawerContext = createContext<SourceEditorDrawerStore | null>(null);
const ResumeEditContext = createContext<ResumeEditCommands | undefined>(undefined);
const DrawnResourceContext = createContext<DrawnResource | null>(null);

/** Draw the source editors of every surface inside this in the drawer that reads `store`. */
export function SourceEditorDrawerProvider({
  store,
  resume,
  children,
}: {
  readonly store: SourceEditorDrawerStore;
  readonly resume?: ResumeEditCommands | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <SourceEditorDrawerContext.Provider value={store}>
      <ResumeEditContext.Provider value={resume}>{children}</ResumeEditContext.Provider>
    </SourceEditorDrawerContext.Provider>
  );
}

/** The open edits an authoring Map drawing can return to through its host. */
export const useDrawerResumeCommands = () => useContext(ResumeEditContext);

/** The drawer store the surfaces inside publish to, or `null` where they draw no source editor. */
export const useSourceEditorDrawer = (): SourceEditorDrawerStore | null =>
  useContext(SourceEditorDrawerContext);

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
 * The editor outlet's editor where a drawer store is provided: it draws
 * nothing in the Resource, and publishes the edit, with the Resource it
 * edits, for as long as it is drawn.
 */
export function DrawerOutletEditor(props: SourceEditorProps) {
  const store = useSourceEditorDrawer();
  const resource = useContext(DrawnResourceContext);
  const [source] = useState(() => Symbol('drawer source edit'));
  // The surface's focus return may change every render; the drawer calls the latest.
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
 * Editor Drawer around it, and the Stage's and the Notes window's, which never
 * begin an edit. It draws nothing.
 */
export const NoSourceEditor: ComponentType<SourceEditorProps> = () => null;

/**
 * The editor a surface's outlet draws: published to the drawer where a store
 * is provided, and nothing where none is.
 */
export const outletEditorFor = (
  store: SourceEditorDrawerStore | null,
): ComponentType<SourceEditorProps> => (store === null ? NoSourceEditor : DrawerOutletEditor);

export function openTabFor(
  drawer: SourceEditorDrawerStore | null,
  resource: NamedResource,
  operations: PluginOperations,
  readOnly: boolean,
): ResourceHost['openSourceTab'] {
  const commit = operations.saveTabSource;
  if (drawer === null || readOnly || commit === undefined) return undefined;
  return (request) => {
    const existing = drawer.edits().find((edit) => edit.resourceId === resource.resourceId);
    if (existing !== undefined) existing.select();
    else drawer.openTab(resource, request, commit, operations.openTabPlacement);
  };
}
