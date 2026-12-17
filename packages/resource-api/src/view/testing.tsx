import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from 'react';
import { act, render, type RenderResult } from '@testing-library/react';
import type { Answer, AssetRef, Size } from '../domain';
import {
  createSourceEditorStore,
  createRailStore,
  ResourceHostProvider,
  type ResourceHost,
  type RunningEdit,
} from './host';
import {
  RAIL_BAND,
  type Assets,
  type ClaimOptions,
  type EmbedProps,
  type Exclusive,
  type OwnClaim,
  type OwnProps,
  type PluginViewProps,
  type RenderedMarkdownProps,
  type SourceEditorProps,
  type Surface,
  type TitleProps,
} from './index';

/**
 * Rendering a plugin's view with a test host (ADR 0142), so a plugin's own
 * tests need nothing but the Resource API: every capability is absent unless
 * granted, a granted commit is recorded and answers as told, the rail's
 * commands are drawn as plain buttons and radio groups, and the host's editor
 * outlet draws a source editor as a text area and is read back as `edits`.
 */

/** The capabilities a test grants; every one is absent unless named. */
export interface Grants {
  readonly title?: boolean;
  readonly content?: boolean;
  readonly map?: boolean;
  readonly claim?: boolean;
  readonly store?: boolean;
  readonly pick?: boolean;
}

/** What a rendered plugin's commits and asset store received, in order. */
export interface Commits<C, M> {
  readonly title: string[];
  readonly content: C[];
  readonly map: M[];
  readonly stored: Blob[];
  /** How many times exclusive work ran. */
  readonly exclusive: number;
  /** How many times the picker was opened. */
  readonly picked: number;
  /**
   * How many Claims were taken and released, and each Claim’s source-edit
   * marker in order, `undefined` where it carried none.
   */
  readonly claims: {
    taken: number;
    released: number;
    readonly sourceEdits: (NonNullable<ClaimOptions['sourceEdit']> | undefined)[];
  };
}

export interface RenderPluginOptions<C, M> {
  readonly content: C;
  readonly map: M;
  readonly grants?: Grants;
  readonly title?: string;
  readonly kind?: string;
  readonly size?: Size;
  readonly selected?: boolean;
  /** What every commit answers; `completed` also applies the value, as a host would. */
  readonly answer?: Answer;
  /** What a granted pick answers. */
  readonly files?: readonly File[];
  /**
   * What the nth opening of a granted picker answers, counting from 1, in
   * place of `files`: a picker the author leaves open is one that never settles.
   */
  readonly picker?: (opening: number) => Promise<readonly File[]>;
  /** Whether a granted `claim()` is refused, as the chain refuses one. */
  readonly claimRefused?: boolean;
  /** Whether the surface says a source edit is open in what it embeds. */
  readonly sourceEditInside?: boolean;
  /** Why the surface withholds its Map content commit for now (`KeptMap.unavailable`). */
  readonly mapUnavailable?: string;
  /**
   * The asset store the surface reaches, over one that reads nothing. `store`
   * and `pick` are offered only where granted.
   */
  readonly assets?: Partial<Assets>;
  /** The band the surface keeps clear for its rail: `RAIL_BAND`, as the Map's, unless given. */
  readonly railBand?: number;
  /**
   * What a granted store answers in place of storing the bytes: a store whose
   * host cannot be reached rejects.
   */
  readonly storing?: (bytes: Blob) => Promise<AssetRef | { readonly refused: string }>;
  /**
   * What a granted Map commit answers in place of `answer`, applying nothing:
   * a commit whose host cannot be reached rejects.
   */
  readonly mapCommitting?: (next: M) => Promise<Answer>;
}

export type RenderedPlugin<C, M> = RenderResult & {
  readonly commits: Commits<C, M>;
  /**
   * Withdraw every commit, store, pick and Claim from the surface, or offer
   * them again, as a host does while a modal is up, while presenting or where
   * the Resource becomes read-only; a Claim already taken stays held.
   */
  readonly withdraw: (withdrawn: boolean) => void;
  /** Change the content from outside the plugin, as another author's Edit or a replacement does. */
  readonly changeContent: (next: C) => void;
  /** Change the Map content from outside the plugin, as another author's Close or a replacement does. */
  readonly changeMap: (next: M) => void;
  /**
   * How many times the commands published to the rail have changed. A host
   * redraws its rail on each change, so a view must not publish new commands
   * when nothing it offers has changed.
   */
  readonly railChanges: () => number;
  /** The source edits registered with the host's editor outlet, as a host reads them. */
  readonly edits: () => readonly RunningEdit[];
};

/** Where a test surface draws an asset from: a URL that names the reference, so a test can see it. */
export const testAssetUrl = (ref: AssetRef): string => `blob:test${ref}`;

const TEST_ASSETS = {
  url: testAssetUrl,
  read: () => Promise.resolve({ refused: 'No asset store in this test.' }),
};

const DEFAULT_SIZE: Size = { width: 200, height: 120 };

/**
 * The embedding a test surface hands its plugin: one component for every
 * render, as a host must. A Resource embedding is drawn as what it was asked
 * for, the Resource's id and the Title passed, with a rename where that Title
 * carries a commit, so a plugin's test reads what it embedded. A Map embedding
 * is drawn as the Space and view asked for (`default` where none is) and
 * whether a Claim was passed, with a choice of another Map where `select`
 * carries a commit: one keeping the Graph it names, and one naming none.
 */
function TestEmbed(props: EmbedProps) {
  if (!('resource' in props)) {
    const { space, select, claim } = props;
    const view = select?.value;
    const choose = select?.commit;
    return (
      <div
        data-testid="embedded-map"
        data-space={space}
        data-map={view?.map ?? 'default'}
        data-graph={view?.graph ?? 'default'}
        data-claimed={claim !== undefined}
      >
        {choose !== undefined && view !== undefined && (
          <button
            type="button"
            aria-label={`Choose another Map than ${view.map}`}
            onClick={() => void choose({ ...view, map: `${view.map}′` })}
          />
        )}
        {choose !== undefined && view !== undefined && (
          <button
            type="button"
            aria-label={`Choose another Map than ${view.map}, naming no Graph`}
            onClick={() => void choose({ map: `${view.map}′` })}
          />
        )}
      </div>
    );
  }
  const { resource, title } = props;
  const commit = title.commit;
  return (
    <div data-testid="embedded-resource" data-resource={resource}>
      <span data-testid="embedded-title">{title.value}</span>
      {commit !== undefined && (
        <button
          type="button"
          aria-label={`Rename embedded ${resource}`}
          onClick={() => void commit(`${title.value}′`)}
        />
      )}
    </div>
  );
}

const WITHDRAWN = { refused: 'Exclusive work is running.' } as const;
const ENDED = { refused: 'The exclusive work has ended.' } as const;

/** A stored Blob's reference: its position, padded to a canonical asset reference's 43 characters. */
export const testAssetRef = (position: number): AssetRef =>
  `/assets/${String(position).padStart(42, 'A')}A`;

/** Whether exclusive work runs on the test page, and which run it is. */
function createTestGate() {
  let run: symbol | null = null;
  const listeners = new Set<() => void>();
  const install = (next: symbol | null) => {
    run = next;
    for (const listener of listeners) listener();
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    running: () => run !== null,
    /** Run `work`, or answer busy where a run is live; `live` answers whether this run still is. */
    async exclusively<T>(work: (live: () => boolean) => Promise<T>): Promise<T | 'busy'> {
      if (run !== null) return 'busy';
      const mine = Symbol('exclusive work');
      install(mine);
      try {
        return await work(() => run === mine);
      } finally {
        install(null);
      }
    },
  };
}

/**
 * Markdown drawn as its text, so a plugin's test reads what it was given,
 * with the name whose repeated heading the host leaves out as `data-drawn-name`.
 */
function TestRenderedMarkdown({ markdown, drawnName, className, edit }: RenderedMarkdownProps) {
  return (
    <>
      <div className={className} data-testid="rendered-markdown" data-drawn-name={drawnName}>
        {markdown}
      </div>
      {edit !== undefined && <button type="button" aria-label={edit.label} onClick={edit.begin} />}
    </>
  );
}

/** The test host's editor outlet draws each editor in a region of its own, so a test sees it was drawn through the outlet. */
function TestOutletEditor(props: SourceEditorProps) {
  const { name = 'Resource', onSave, onCancel, saving = false, changed = false, refusal } = props;
  return (
    <div data-testid="editor-outlet" data-changed={changed}>
      <TestSourceEditor {...props} />
      {refusal !== undefined && refusal !== null && <p role="alert">{refusal}</p>}
      {onSave !== undefined && (
        <button
          type="button"
          aria-label={`Save Resource ${name}`}
          disabled={saving}
          onClick={onSave}
        />
      )}
      {onCancel !== undefined && (
        <button
          type="button"
          aria-label={`Cancel editing Resource ${name}`}
          disabled={saving}
          onClick={onCancel}
        />
      )}
    </div>
  );
}

/** A source editor drawn as a text area. */
function TestSourceEditor({
  value,
  onValueChange,
  ariaLabel,
  autoFocus,
  onSave,
}: SourceEditorProps) {
  return (
    <textarea
      aria-label={ariaLabel}
      value={value}
      ref={(element) => {
        if (autoFocus === true) element?.focus();
      }}
      onChange={(event) => onValueChange(event.target.value)}
      onKeyDown={(event) => {
        // Escape discards nothing, as in the Editor Drawer (ADR 0193).
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) onSave?.();
      }}
    />
  );
}

/**
 * One Claim per surface, as a host's chain holds one per drawing: taking it
 * again answers the same Claim, and one release ends it, so exclusive work
 * asked for after that answers busy.
 */
function createClaimHold() {
  let held = false;
  return {
    held: () => held,
    take: () => {
      held = true;
    },
    release: () => {
      held = false;
    },
  };
}

/**
 * The Title, read from context rather than closed over, so the harness hands
 * the plugin one Title component for its lifetime, as a host does.
 */
const TestTitleContext = createContext('');

function TestTitle({ className }: TitleProps) {
  const title = useContext(TestTitleContext);
  return (
    <h2 className={className} data-testid="plugin-title">
      {title}
    </h2>
  );
}

function TestOwn({ children, className }: OwnProps) {
  return (
    <div className={className} data-testid="plugin-own">
      {children}
    </div>
  );
}

function TestRail({ host }: { readonly host: ReturnType<typeof createRailStore> }) {
  const commands = useSyncExternalStore(host.subscribe, host.commands);
  if (commands.length === 0) return null;
  return (
    <div role="toolbar" aria-label="Rail">
      {commands.map((command) =>
        command.kind === 'action' ? (
          <button
            key={command.id}
            type="button"
            aria-label={command.label}
            aria-keyshortcuts={command.keyshortcuts}
            aria-description={command.description}
            aria-disabled={command.disabled}
            onClick={command.disabled ? undefined : command.run}
          >
            {command.icon}
          </button>
        ) : (
          <div key={command.id} role="radiogroup" aria-label={command.label}>
            {command.choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                role="radio"
                aria-label={choice.label}
                aria-checked={choice.id === command.chosen}
                onClick={() => command.choose(choice.id)}
              >
                {choice.icon}
              </button>
            ))}
          </div>
        ),
      )}
    </div>
  );
}

/**
 * Render `View` on a test surface. The Title, content and Map content start at
 * the values given; a granted commit records what it was given and answers
 * `answer`, applying the value when that is `completed`.
 */
export function renderPlugin<C, M>(
  View: ComponentType<PluginViewProps<C, M>>,
  options: RenderPluginOptions<C, M>,
): RenderedPlugin<C, M> {
  let exclusiveRuns = 0;
  let pickerOpenings = 0;
  const commits: Commits<C, M> = {
    title: [],
    content: [],
    map: [],
    stored: [],
    get exclusive() {
      return exclusiveRuns;
    },
    get picked() {
      return pickerOpenings;
    },
    claims: { taken: 0, released: 0, sourceEdits: [] },
  };
  const grants = options.grants ?? {};
  const answer: Answer = options.answer ?? 'completed';
  const gate = createTestGate();
  let authoringWithdrawn = false;
  const authoringListeners = new Set<() => void>();
  const subscribeAuthoring = (listener: () => void) => {
    authoringListeners.add(listener);
    return () => authoringListeners.delete(listener);
  };
  const withdrawn = () => authoringWithdrawn;
  const files = [...(options.files ?? [])];
  const store = (bytes: Blob): Promise<AssetRef | { readonly refused: string }> => {
    if (options.storing !== undefined) return options.storing(bytes);
    if (answer !== 'completed' && answer !== 'unchanged') return Promise.resolve(answer);
    commits.stored.push(bytes);
    return Promise.resolve(testAssetRef(commits.stored.length));
  };
  const pick = async (): Promise<File[]> => {
    pickerOpenings += 1;
    if (gate.running()) return [];
    return [...(await (options.picker?.(pickerOpenings) ?? files))];
  };
  const hold = createClaimHold();
  // One rail for the surface's life, counting each change to what is published.
  const rail = createRailStore();
  let railChanges = 0;
  rail.subscribe(() => {
    railChanges += 1;
  });
  // One editor outlet for the surface's life, as a host keeps its own.
  const editor = createSourceEditorStore(TestOutletEditor);
  const contentChanges = new Set<(next: C) => void>();
  const mapChanges = new Set<(next: M) => void>();
  /** A commit answering refused when `live` says it is not, as the host's withdrawn and ended commits do. */
  const guarded =
    <T, A>(commit: (next: T) => Promise<A>, live: () => boolean, refusal: { refused: string }) =>
    (next: T): Promise<A | { readonly refused: string }> =>
      live() ? commit(next) : Promise.resolve(refusal);

  function Harness() {
    const [title, setTitle] = useState(options.title ?? 'Resource');
    const [content, setContent] = useState(options.content);
    useEffect(() => {
      contentChanges.add(setContent);
      return () => {
        contentChanges.delete(setContent);
      };
    }, []);
    const [mapValue, setMapValue] = useState(options.map);
    useEffect(() => {
      mapChanges.add(setMapValue);
      return () => {
        mapChanges.delete(setMapValue);
      };
    }, []);
    const exclusiveRunning = useSyncExternalStore(gate.subscribe, gate.running);
    const authoringOff = useSyncExternalStore(subscribeAuthoring, withdrawn);
    const running = exclusiveRunning || authoringOff;
    const host: ResourceHost = useMemo(
      () => ({
        Title: TestTitle,
        Own: TestOwn,
        rail,
        RenderedMarkdown: TestRenderedMarkdown,
        editor,
        railBand: options.railBand ?? RAIL_BAND,
      }),
      [],
    );
    // One set of commits while what is offered stays the same, as a host keeps
    // its own, so a plugin keying work on a commit sees what a host gives it.
    const offeredNow = useMemo(() => {
      const settle =
        <T,>(record: T[], apply: (next: T) => void) =>
        (next: T) => {
          record.push(next);
          if (answer === 'completed') apply(next);
          return Promise.resolve(answer);
        };
      const titleCommit = settle(commits.title, setTitle);
      const contentCommit = settle(commits.content, setContent);
      const mapCommitting = options.mapCommitting;
      const mapCommit =
        mapCommitting === undefined
          ? settle(commits.map, setMapValue)
          : (next: M) => {
              commits.map.push(next);
              return mapCommitting(next);
            };
      const granted = {
        title: grants.title === true ? titleCommit : undefined,
        content: grants.content === true ? contentCommit : undefined,
        map: grants.map === true ? mapCommit : undefined,
        store: grants.store === true ? (options.assets?.store ?? store) : undefined,
      };
      const idle = () => !gate.running();
      const offered = <T,>(commit: T | undefined) => (running ? undefined : commit);
      const plain = <T, A>(commit: ((next: T) => Promise<A>) | undefined) =>
        offered(commit === undefined ? undefined : guarded(commit, idle, WITHDRAWN));
      const claim: OwnClaim<C, M> = {
        release: () => hold.release(),
        exclusively: (work) => {
          if (!hold.held()) return Promise.resolve('busy' as const);
          return gate.exclusively((live) => {
            exclusiveRuns += 1;
            const ownCommit = <T, A>(commit: ((next: T) => Promise<A>) | undefined) =>
              commit === undefined ? undefined : guarded(commit, live, ENDED);
            const own: Exclusive<C, M> = {
              title: ownCommit(granted.title),
              content: ownCommit(granted.content),
              map: ownCommit(granted.map),
              store: ownCommit(granted.store),
            };
            return work(own);
          });
        },
      };
      const assets: Assets = {
        url: options.assets?.url ?? TEST_ASSETS.url,
        read: options.assets?.read ?? TEST_ASSETS.read,
        store: plain(granted.store),
        pick: grants.pick === true ? offered(pick) : undefined,
      };
      return {
        title: plain(granted.title),
        content: plain(granted.content),
        map: plain(granted.map),
        claim:
          grants.claim === true && !running
            ? (claimOptions?: ClaimOptions) => {
                if (options.claimRefused === true) return undefined;
                hold.take();
                commits.claims.taken += 1;
                commits.claims.sourceEdits.push(claimOptions?.sourceEdit);
                return {
                  ...claim,
                  release: () => {
                    commits.claims.released += 1;
                    claim.release();
                  },
                };
              }
            : undefined,
        assets,
      };
    }, [running]);
    const surface: Surface<C, M> = {
      resource: { id: 'resource', title, kind: options.kind ?? 'test', content },
      title: { value: title, commit: offeredNow.title },
      content: { value: content, commit: offeredNow.content },
      map: { value: mapValue, commit: offeredNow.map, unavailable: options.mapUnavailable },
      size: options.size ?? DEFAULT_SIZE,
      selected: options.selected ?? false,
      claim: offeredNow.claim,
      sourceEditInside: options.sourceEditInside,
      assets: offeredNow.assets,
      Embed: TestEmbed,
    };
    return (
      <TestTitleContext.Provider value={title}>
        <ResourceHostProvider host={host}>
          <View surface={surface} />
          <TestRail host={rail} />
        </ResourceHostProvider>
      </TestTitleContext.Provider>
    );
  }

  const rendered = render(<Harness />);
  const withdraw = (next: boolean): void => {
    act(() => {
      authoringWithdrawn = next;
      for (const listener of authoringListeners) listener();
    });
  };
  const changeContent = (next: C): void => {
    act(() => {
      for (const change of contentChanges) change(next);
    });
  };
  const changeMap = (next: M): void => {
    act(() => {
      for (const change of mapChanges) change(next);
    });
  };
  return Object.assign(rendered, {
    commits,
    withdraw,
    changeContent,
    changeMap,
    railChanges: () => railChanges,
    edits: editor.edits,
  });
}
