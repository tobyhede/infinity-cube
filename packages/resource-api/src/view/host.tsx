import { createContext, useContext, type ComponentType, type ReactNode } from 'react';
import type { AssetRef, ResourceId } from '../domain';
import type {
  OwnProps,
  RailCommand,
  RenderedMarkdownProps,
  SourceEditorProps,
  TitleProps,
} from './index';

/**
 * The host half of the Resource API's view (ADR 0142): what a surface provides
 * the API's components with. A plugin draws through `Title`, `Own` and `Rail`
 * and never reaches this entry, which `eslint.config.js` refuses to a
 * plugin's source, so a plugin cannot put a host of its own around its view.
 */

/** Where a plugin's rail commands go, so the host can draw them wherever its rail is. */
export interface RailOutlet {
  readonly publish: (source: symbol, commands: readonly RailCommand[]) => void;
  readonly withdraw: (source: symbol) => void;
}

/** A source edit that is running, as its view registers it with the host. */
export interface RunningEdit {
  readonly resource: ResourceId;
  /** Whether this edit holds its Claim. */
  readonly holdsClaim: boolean;
}

/**
 * Where a source-edited view's editor goes, so the host decides where an
 * editor is drawn (ADR 0192): the view draws its source editor as `Editor`,
 * and registers its edit for as long as it runs.
 */
export interface SourceEditorOutlet {
  /**
   * The host's source editor, drawn where the host draws editors: the
   * Editor Drawer, or nowhere on a surface that has none. `Mod-Enter` runs the
   * view's `onSave`, and `Escape` discards nothing (ADR 0193); neither goes
   * further.
   */
  readonly Editor: ComponentType<SourceEditorProps>;
  readonly register: (source: symbol, edit: RunningEdit) => void;
  readonly withdraw: (source: symbol) => void;
}

/** Returning to an existing draft can be refused if exclusive work began after the command was drawn. */
export type ResumeSourceEdit = () => 'busy' | undefined;
export type ResumeEditCommands = ReadonlyMap<string, ResumeSourceEdit>;

/** What a source-edited view asks the host for to open its source in a tab. */
export interface SourceTabRequest {
  readonly text: string;
  readonly url: AssetRef;
  readonly mediaType: string;
  readonly ariaLabel: string;
  readonly labelForName?: (name: string) => string;
  readonly opensOnSave: boolean;
}

export type SaveTabSource = (
  base: AssetRef,
  bytes: Blob | undefined,
) => Promise<AssetRef | { readonly refused: string; readonly workingUrl?: AssetRef }>;

/** What a host provides the API's components with. */
export interface ResourceHost {
  /** Complete a live Resource Title rename before Edit takes focus. */
  readonly completeTitleBeforeEdit?: (() => boolean) | undefined;
  readonly openSourceTab?: ((request: SourceTabRequest) => void) | undefined;
  readonly Title: ComponentType<TitleProps>;
  readonly Own: ComponentType<OwnProps>;
  readonly rail: RailOutlet;
  /**
   * Markdown rendered as every surface renders it: one parser and sanitiser,
   * so the same text never reads differently on the Map and on the Stage.
   */
  readonly RenderedMarkdown: ComponentType<RenderedMarkdownProps>;
  readonly editor: SourceEditorOutlet;
  /** Edits this drawing may return to, keyed by the Resource owning each draft (ED-84). */
  readonly resumeEdits?: ResumeEditCommands | undefined;
  /**
   * The band along the top of the rect the host keeps clear for its rail, in
   * pixels: {@link RAIL_BAND} where it draws a rail over the rect, 0 where it
   * draws none.
   */
  readonly railBand: number;
}

const ResourceHostContext = createContext<ResourceHost | null>(null);

/** Provide a host for the plugin view rendered inside it. */
export function ResourceHostProvider({
  host,
  children,
}: {
  readonly host: ResourceHost;
  readonly children?: ReactNode;
}) {
  return <ResourceHostContext.Provider value={host}>{children}</ResourceHostContext.Provider>;
}

/** The host a plugin's component is drawn inside. */
export const useResourceHost = (component: string): ResourceHost => {
  const host = useContext(ResourceHostContext);
  if (host === null) throw new Error(`<${component}> is drawn only inside a Resource surface.`);
  return host;
};

/**
 * A rail outlet a host reads back: the commands published, its own sources'
 * before its embedded outlet's, each in the order their sources first published.
 */
export interface RailStore extends RailOutlet {
  readonly commands: () => readonly RailCommand[];
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * The outlet for the commands of a Resource drawn inside this one, as an
   * Open Reference draws its Target: drawn after every command published to
   * the store itself, however the two mounted.
   */
  readonly embedded: RailOutlet;
}

/** A rail outlet that keeps what is published, for a host to draw. */
export function createRailStore(): RailStore {
  // A child's layout effect runs before its parent's, so a Resource drawn
  // inside another publishes first when both mount together: the order of the
  // two is the store's, not the mount's.
  const own = new Map<symbol, readonly RailCommand[]>();
  const inner = new Map<symbol, readonly RailCommand[]>();
  const listeners = new Set<() => void>();
  let snapshot: readonly RailCommand[] = [];
  const changed = () => {
    snapshot = [...own.values(), ...inner.values()].flat();
    for (const listener of [...listeners]) listener();
  };
  const outlet = (published: Map<symbol, readonly RailCommand[]>): RailOutlet => ({
    publish: (source, commands) => {
      if (published.get(source) === commands) return;
      published.set(source, commands);
      changed();
    },
    withdraw: (source) => {
      if (!published.delete(source)) return;
      changed();
    },
  });
  return {
    ...outlet(own),
    embedded: outlet(inner),
    commands: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** An editor outlet a host reads back: the edits that run, in the order they first registered. */
export interface SourceEditorStore extends SourceEditorOutlet {
  readonly edits: () => readonly RunningEdit[];
  readonly subscribe: (listener: () => void) => () => void;
}

/** An editor outlet that draws `Editor` and keeps the edits registered, for a host to read. */
export function createSourceEditorStore(
  Editor: ComponentType<SourceEditorProps>,
): SourceEditorStore {
  const registered = new Map<symbol, RunningEdit>();
  const listeners = new Set<() => void>();
  let snapshot: readonly RunningEdit[] = [];
  const changed = () => {
    snapshot = [...registered.values()];
    for (const listener of [...listeners]) listener();
  };
  return {
    Editor,
    register: (source, edit) => {
      const was = registered.get(source);
      if (was?.resource === edit.resource && was.holdsClaim === edit.holdsClaim) return;
      registered.set(source, edit);
      changed();
    },
    withdraw: (source) => {
      if (!registered.delete(source)) return;
      changed();
    },
    edits: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
