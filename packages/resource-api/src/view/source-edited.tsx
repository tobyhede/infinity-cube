import { sourceDrawingState, type Drawn } from './source-drawing-state';
import { useResourceHost } from './host';
import {
  beginOnceTitleCompletes,
  beginOrResumeSourceEdit,
  createSourceEdit,
  beginSourceTab,
  sourceAuthorable,
  type SourceEditOffer,
} from './source-edit';
import {
  READING,
  sourceTextShouldRead,
  sourceTextState,
  type SourceText,
  type SourceTextRead,
  type TextAnswer,
} from './source-text-state';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { z } from 'zod';
import {
  lineFeedText,
  titleName,
  type AssetRef,
  type ResourceId,
  type ResourcePlugin,
} from '../domain';
import {
  CloseIcon,
  definePluginView,
  OpenIcon,
  Rail,
  Title,
  useRailBand,
  type Assets,
  type Creation,
  type PluginView,
  type PluginViewProps,
  type RailCommand,
} from './index';

/**
 * The whole view of a plugin whose content is one text asset its author edits
 * in the source editor, as the Markdown and Mermaid Resources' are. "Source"
 * here is that authored text, as in the source editor, and not a directory
 * reader's Source.
 *
 * The plugin hands over its words, its glyph, how its Open content is drawn
 * (`draw`, where drawing it takes work, and `Drawn`), and the media type a
 * Save stores; this module owns every lifetime around them. It draws the
 * Title, and the drawn text where the Map content says it is Open. Open and
 * Close are its rail commands, each one Map content commit that keeps the
 * rest of the Map content and changes no size (ADR 0178). Editing is its own
 * mode: a Claim, a draft, and the source editor drawn through the host's
 * editor outlet with the edit's Save and Cancel, Save storing the text and
 * committing its URL. The Resource stays drawn as the Map stores it while it
 * is edited (ADR 0192). A click elsewhere leaves the draft up.
 */

/** The colour scheme a Resource's rect is drawn in. */
export type SourceScheme = 'light' | 'dark';

/** Open content as far as `draw` has drawn it. */
export type SourceDrawing<D> =
  | { readonly state: 'drawing' }
  | { readonly state: 'drawn'; readonly drawn: D }
  | { readonly state: 'failed'; readonly error: unknown };

/**
 * What a plugin draws its Open content with. It is drawn in a positioned box
 * filling the rect below the Title, which a drawing may fill, as a Mermaid
 * diagram does (ADR 0191); on a surface with no height of its own, that box is
 * as tall as its content.
 */
export interface SourceDrawnProps<D> {
  readonly drawing: SourceDrawing<D>;
  /** The Resource's Title as a name, already drawn above the content. */
  readonly name: string;
  /** Whether Edit is offered, so the content may name it. */
  readonly mayEdit: boolean;
  /** A press on the content begins an edit, where it is selected and Edit is offered. */
  readonly edit?: { readonly label: string; readonly begin: () => void } | undefined;
}

/** Where `draw` draws: the rect's colour scheme, and an unseen element to lay its drawing out in. */
export interface SourceDrawAt {
  readonly scheme: SourceScheme;
  /**
   * Zero height and no layout width of its own: it shrinks to what is laid out
   * in it, within the rect. A drawing that must be laid out at a set width is
   * laid out in a child of that width, which `draw` adds and removes.
   */
  readonly scratch: HTMLElement;
}

/** What a source-edited plugin hands the module besides how its content is drawn. */
interface SourceEditedWords {
  /** The media type a Save stores the draft as. */
  readonly mediaType: string;
  /**
   * Whether a Save leaves the Resource Open, committing Open after the text is
   * committed where it was Closed (ADR 0191). Absent, a Save leaves it as it
   * was before the edit, as Cancel and `Escape` do (ADR 0178).
   */
  readonly opensOnSave?: boolean | undefined;
  readonly names: {
    /** What the text is called, as `Markdown source`: the editor is `<source> of <Title>`. */
    readonly source: string;
    /** The note where the text cannot be read, as `This text cannot be read.` */
    readonly content: string;
    /** The refusal where Edit cannot read the text, as `This text cannot be read, so it cannot be edited.` */
    readonly uneditable: string;
    /** The status where a Save failed rather than being refused, as `The text could not be saved.` */
    readonly unsaved: string;
  };
  readonly Glyph: ComponentType<{ readonly size?: number | undefined }>;
}

/**
 * A source-edited plugin's inputs. With `draw`, Open content is what `draw`
 * answers for the text read, drawn later; without it, Open content is the
 * text itself, drawn at once.
 */
export type SourceEdited<D = string> = SourceEditedWords &
  (
    | {
        /**
         * Open content for a text that takes no drawing work, as a blank
         * source's note, or `undefined` where the text must be drawn. What it
         * answers is drawn in the render that has the text, and `draw` is not
         * called for that text. It runs during render, so it is pure.
         */
        readonly drawAtOnce?: ((text: string) => D | undefined) | undefined;
        readonly draw: (text: string, at: SourceDrawAt) => Promise<D>;
        readonly Drawn: ComponentType<SourceDrawnProps<D>>;
      }
    | {
        readonly drawAtOnce?: undefined;
        readonly draw?: undefined;
        readonly Drawn: ComponentType<SourceDrawnProps<string>>;
      }
  );

/** The inset the content is drawn at inside the rect. */
const INSET = 12;

/** The room a Closed Title keeps below it, which an Open one does not. */
const CLOSED_FOOT = 8;

/** What a note says where reading the text failed rather than being refused. */
const UNREAD = 'Reading it failed.';

/** What a failed Save's status says after the plugin's words. */
const DRAFT_KEPT = 'Your draft is kept; Save again to retry.';

/** Read source for display while Open or for editing while Closed, reusing known text. */
function useText(
  url: AssetRef,
  assets: Assets,
  known: KnownText,
  open: boolean,
  answerEdit?: (answer: TextAnswer) => void,
): SourceText {
  const wanted = open || answerEdit !== undefined;
  const currentEdit = useRef(answerEdit);
  useLayoutEffect(() => {
    currentEdit.current = answerEdit;
  }, [answerEdit]);
  const [read, setRead] = useState<SourceTextRead>(() => ({ url, text: READING }));
  const readAsset = assets.read;
  const state = sourceTextState(read, url, wanted, known.text(url));
  const nextRead = state.read;
  if (nextRead !== read) setRead(nextRead);
  useLayoutEffect(() => {
    if (!sourceTextShouldRead(wanted, known.text(url))) return undefined;
    let live = true;
    const finish = (text: TextAnswer): void => {
      if (!live) return;
      if (text.state === 'read') known.remember(url, text.text);
      setRead({ url, text });
      currentEdit.current?.(text);
    };
    void readAsset(url)
      .then(async (answer): Promise<TextAnswer> =>
        answer instanceof Blob
          ? { state: 'read', text: await textOf(answer) }
          : { state: 'refused', refused: answer.refused },
      )
      .then(finish, () => finish({ state: 'refused', refused: UNREAD }));
    return () => {
      live = false;
    };
  }, [url, readAsset, known, wanted]);
  return state.visible;
}

/** What a reader asked for text answers. */
const readText = z.string();

/** A Blob's bytes as UTF-8 text. */
const textOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(readText.parse(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('The text could not be read.'));
    reader.readAsText(blob);
  });

/** The one text a view knows, so a view that Saves many times holds one. */
interface KnownText {
  /** The text known at `url`, if it is the one known. */
  readonly text: (url: string) => string | undefined;
  /** Know `text` at `url`, in place of the text known before. */
  readonly remember: (url: string, text: string) => void;
}

const createKnownText = (): KnownText => {
  let known: { readonly url: string; readonly text: string } | null = null;
  return {
    text: (url) => (known?.url === url ? known.text : undefined),
    remember: (url, text) => {
      known = { url, text };
    },
  };
};

/**
 * How Open content is drawn from the text: at once, in the render that has
 * the text, where `atOnce` answers, and otherwise later, by `draw`. Without
 * `draw`, `atOnce` answers every text.
 */
interface Drawer<D> {
  readonly atOnce: (text: string) => D | undefined;
  readonly draw?: ((text: string, at: SourceDrawAt) => Promise<D>) | undefined;
}

/**
 * The colour scheme `element` is drawn in: its computed `color-scheme`, and
 * where that offers both, the one the browser prefers.
 */
const schemeOf = (element: Element): SourceScheme => {
  const offered = getComputedStyle(element).colorScheme.split(/\s+/u);
  if (!offered.includes('dark')) return 'light';
  if (!offered.includes('light')) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

/**
 * The colour scheme the element `at` holds is drawn in, read again whenever
 * the document root's attributes change or the browser's preference does. A
 * `color-scheme` changed on any other element is not seen until one of those
 * changes.
 */
function useScheme(at: RefObject<Element | null>, wanted: boolean): SourceScheme {
  // The document's scheme until the element itself is read, so the first
  // drawing is not drawn in a scheme about to change.
  const [scheme, setScheme] = useState<SourceScheme>(() =>
    wanted ? schemeOf(document.documentElement) : 'light',
  );
  useEffect(() => {
    if (!wanted) return undefined;
    const read = (): void => {
      if (at.current !== null) setScheme(schemeOf(at.current));
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true });
    const preference = window.matchMedia('(prefers-color-scheme: dark)');
    preference.addEventListener('change', read);
    return () => {
      observer.disconnect();
      preference.removeEventListener('change', read);
    };
  }, [at, wanted]);
  return scheme;
}

/**
 * Open content for `text` in `scheme`, or `null` while there is no text to
 * draw. For a text `atOnce` answers, that answer is drawn in the same render.
 * Otherwise `draw` is run after the render, laid out in the element `scratch`
 * holds; what it last drew is kept, so a text and scheme it drew are not
 * drawn again however often the content stops being wanted. A failure is
 * shown but not kept: once the content is not wanted it is forgotten, and
 * the next time it is wanted it is drawn again. An answer for a text or
 * scheme no longer wanted, or after the view is gone, is dropped.
 */
function useDrawing<D>(
  text: string | null,
  scheme: SourceScheme,
  drawer: Drawer<D>,
  scratch: RefObject<HTMLElement | null>,
): SourceDrawing<D> | null {
  const [kept, setKept] = useState<Drawn<SourceDrawing<D>> | null>(null);
  const [failed, setFailed] = useState<Drawn<SourceDrawing<D>> | null>(null);
  const atOnce = text === null ? undefined : drawer.atOnce(text);
  const {
    failed: nextFailure,
    visible,
    drawText,
  } = sourceDrawingState({
    text,
    scheme,
    kept,
    failed,
    atOnce,
  });
  // Clearing a stale draw failure must not interrupt a source edit store update.
  useLayoutEffect(() => {
    queueMicrotask(() => setFailed((current) => (current === failed ? nextFailure : current)));
  }, [failed, nextFailure]);
  const { draw } = drawer;
  useEffect(() => {
    if (drawText === null || draw === undefined) return undefined;
    const container = scratch.current;
    if (container === null) return undefined;
    let live = true;
    const drawNow = async (): Promise<SourceDrawing<D>> => {
      try {
        return { state: 'drawn', drawn: await draw(drawText, { scheme, scratch: container }) };
      } catch (error) {
        return { state: 'failed', error };
      }
    };
    void drawNow().then((drawing) => {
      if (!live) return;
      const next = { text: drawText, scheme, drawing };
      if (drawing.state === 'drawn') setKept(next);
      else setFailed(next);
    });
    return () => {
      live = false;
    };
  }, [drawText, scheme, draw, scratch]);
  return visible;
}

/**
 * The view fills its rect at least, in flow, so content longer than the rect
 * grows past it, for the surface to clip or scroll. A running edit keeps to
 * the rect, where the source editor scrolls.
 */
const fill: CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  minHeight: '100%',
};

/** A 14px rail glyph of Lucide's path data, hidden from assistive technology as every rail glyph is. */
export function RailGlyph({
  strokeWidth = 2,
  children,
}: {
  readonly strokeWidth?: number;
  readonly children: ReactNode;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Lucide's `Pencil`. */
const EditIcon = () => (
  <RailGlyph>
    <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
    <path d="m15 5 4 4" />
  </RailGlyph>
);

interface ViewParts<D> {
  readonly kindName: string;
  readonly words: SourceEditedWords;
  readonly drawer: Drawer<D>;
  readonly Drawn: ComponentType<SourceDrawnProps<D>>;
}

/** The view of a source-edited plugin, its words and drawing fixed when the plugin is built. */
function sourceEditedView<
  C extends { readonly url: AssetRef },
  M extends { readonly open: boolean },
  D,
>({ kindName, words, drawer, Drawn }: ViewParts<D>): ComponentType<PluginViewProps<C, M>> {
  const { mediaType, names, Glyph, opensOnSave = false } = words;
  const unsaved = `${names.unsaved} ${DRAFT_KEPT}`;

  function SourceEditedView({ surface }: PluginViewProps<C, M>) {
    const name = titleName(surface.title.value);
    const url = surface.content.value.url;
    const [known] = useState(createKnownText);
    const mapValue = surface.map.value;
    const open = mapValue.open;
    const [editRead, setEditRead] = useState<{
      readonly resourceId: ResourceId;
      readonly url: AssetRef;
    } | null>(null);
    const mapCommit = surface.map.commit;
    const contentCommit = surface.content.commit;
    const currentContent = surface.content.value;
    const store = surface.assets.store;
    const takeClaim = surface.claim;
    const [refusal, setRefusal] = useState<string | null>(null);
    const offered: SourceEditOffer<C, M> = {
      content: currentContent,
      map: mapValue,
      commitContent: contentCommit,
      commitMap: mapCommit,
      store,
      claim: takeClaim,
      claimSourceEdit: surface.claimSourceEdit,
    };
    const [edit] = useState(() =>
      createSourceEdit<C, M>(
        { mediaType, unsaved, opensOnSave },
        { offered, remember: known.remember, say: setRefusal },
      ),
    );
    // Equal host values must not republish rail commands. See the test
    // “publishes the same rail commands when the host hands it equal content and Map content again”.
    useLayoutEffect(() => {
      edit.offer(offered);
    });
    const editing = useSyncExternalStore(edit.subscribe, edit.state, edit.state);
    useEffect(() => edit.drop, [edit]);
    const root = useRef<HTMLDivElement | null>(null);
    const scratch = useRef<HTMLDivElement | null>(null);
    // Only a drawing drawn later is drawn in a scheme, so only its view reads one.
    const scheme = useScheme(root, drawer.draw !== undefined);
    const railBand = useRailBand();

    const { editor, resumeEdits, openSourceTab, completeTitleBeforeEdit } =
      useResourceHost('SourceEditedView');
    const beginSource = useCallback(
      (text: string) => {
        beginSourceTab(
          openSourceTab,
          {
            text,
            url,
            mediaType,
            ariaLabel: `${names.source} of ${name}`,
            labelForName: (currentName) => `${names.source} of ${currentName}`,
            opensOnSave,
          },
          edit.begin,
        );
      },
      [edit, openSourceTab, url, name],
    );
    const mayAuthor = sourceAuthorable(openSourceTab, offered);
    const answerEdit = useCallback(
      (answer: TextAnswer) => {
        setEditRead(null);
        if (answer.state === 'refused') setRefusal(names.uneditable);
        else beginOnceTitleCompletes(() => beginSource(answer.text), completeTitleBeforeEdit);
      },
      [beginSource, completeTitleBeforeEdit],
    );
    const resourceId = surface.resource.id;
    const readingForEdit = editRead?.url === url && editRead.resourceId === resourceId && mayAuthor;
    if (editRead !== null && !readingForEdit) setEditRead(null);
    const text = useText(url, surface.assets, known, open, readingForEdit ? answerEdit : undefined);
    const readable = text.state === 'read' ? text.text : null;
    // Open content is drawn while it is Open, an edit or none: the editor is
    // the host's to draw, so the Resource stays as the Map stores it (ADR 0192).
    const drawing = useDrawing(open ? readable : null, scheme, drawer, scratch);
    const resumeEdit = resumeEdits?.get(resourceId);
    const mayEdit = resumeEdit !== undefined || (readable !== null && mayAuthor);
    const mayEditClosed = !open && mayAuthor;
    const beginNewEdit = useCallback(() => {
      if (readable !== null) beginSource(readable);
      else {
        setRefusal(null);
        setEditRead({ resourceId, url });
      }
    }, [readable, beginSource, resourceId, url]);
    const runs = editing !== null;
    const beginEdit = useCallback(
      () =>
        beginOrResumeSourceEdit(
          resumeEdit,
          runs,
          beginNewEdit,
          setRefusal,
          completeTitleBeforeEdit,
        ),
      [resumeEdit, runs, beginNewEdit, completeTitleBeforeEdit],
    );

    // Registered for as long as the edit runs, saying whether it holds the Claim: the test
    // “registers its edit while it runs, holding the Claim, and withdraws it when the edit ends”.
    const [registration] = useState(() => Symbol('source edit'));
    const holdsClaim = editing?.claimed === true;
    // The rail reads only these from the edit, so typing does not republish it.
    const saving = editing?.saving === true;
    useLayoutEffect(() => {
      if (runs) editor.register(registration, { resource: resourceId, holdsClaim });
      else editor.withdraw(registration);
    }, [editor, registration, runs, resourceId, holdsClaim]);
    useLayoutEffect(() => () => editor.withdraw(registration), [editor, registration]);

    const commands = useMemo((): readonly RailCommand[] => {
      // Open and Close are one command whose name swaps, so a keyboard author's
      // focus stays on it across both.
      const openClose = (opens: boolean) =>
        ({
          kind: 'action',
          id: 'open-close',
          label: `${opens ? 'Open' : 'Close'} Resource ${name}`,
          icon: opens ? <OpenIcon /> : <CloseIcon />,
        }) as const;
      const offerEdit: RailCommand[] =
        resumeEdit !== undefined || (!runs && (mayEdit || mayEditClosed))
          ? [
              {
                kind: 'action',
                id: 'edit',
                label: `Edit Resource ${name}`,
                icon: <EditIcon />,
                run: beginEdit,
              },
            ]
          : [];
      if (runs) {
        // Save and Cancel go to the host's editor outlet, which draws them
        // with the editor (ADR 0193); the current Open or Close control keeps
        // its place, unavailable.
        return mapCommit === undefined
          ? offerEdit
          : [...offerEdit, { ...openClose(!open), run: () => undefined, disabled: true }];
      }
      if (mapCommit === undefined) return offerEdit;
      return [...offerEdit, { ...openClose(!open), run: () => edit.setOpen(!open) }];
    }, [runs, resumeEdit, name, edit, mapCommit, mayEdit, mayEditClosed, beginEdit, open]);

    const drawnOpen = open;
    const maySave = contentCommit !== undefined && store !== undefined && holdsClaim;

    return (
      <div
        // Closed, the Title sits at the foot of the rect, as every Closed
        // Resource's does.
        style={!drawnOpen ? { ...fill, height: '100%', justifyContent: 'flex-end' } : fill}
        ref={root}
        data-open={open}
        data-editing={editing !== null}
      >
        <div
          // The Title row is the rect's first child, as every Resource's is.
          style={{
            padding: `${railBand}px ${INSET}px ${drawnOpen ? 0 : CLOSED_FOOT}px`,
            minHeight: 0,
          }}
        >
          <Title />
        </div>
        {drawer.draw !== undefined && (
          <div
            // Where `draw` lays its drawing out: unseen, in the rect's own
            // fonts, and never the document body, which it would grow.
            ref={scratch}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              height: 0,
              overflow: 'hidden',
              visibility: 'hidden',
              pointerEvents: 'none',
            }}
          />
        )}
        {!drawnOpen && (
          // The kind glyph sits in the band along the top, at its right, as
          // every Closed Resource's does; an Open one draws none.
          <span
            role="img"
            aria-label={kindName}
            style={{ position: 'absolute', top: 8, right: 8, display: 'flex' }}
          >
            <Glyph />
          </span>
        )}
        {drawnOpen && (
          // Positioned, and filling the Resource below the Title.
          <div style={{ position: 'relative', flex: 1 }}>
            {text.state === 'refused' ? (
              <p role="note" style={{ margin: 0, padding: INSET, fontSize: 12 }}>
                {`${names.content} ${text.refused}`}
              </p>
            ) : drawing !== null ? (
              <Drawn
                drawing={drawing}
                name={name}
                mayEdit={mayEdit}
                edit={
                  mayEdit && surface.selected
                    ? { label: `Edit ${names.source} of ${name}`, begin: beginEdit }
                    : undefined
                }
              />
            ) : null}
          </div>
        )}
        {editing !== null && (
          // Drawn where the host draws editors (ADR 0192): the Editor Drawer
          // in the application, so nothing of it lands in the rect there.
          <editor.Editor
            value={editing.draft}
            onValueChange={edit.type}
            ariaLabel={`${names.source} of ${name}`}
            autoFocus={editing.claimed}
            onSave={maySave ? edit.save : undefined}
            // Cancel waits for a Save under way, so a refused Save keeps its draft.
            onCancel={edit.escape}
            name={name}
            changed={lineFeedText(editing.draft) !== editing.base}
            saving={saving}
            refusal={refusal}
          />
        )}
        {editing === null && refusal !== null && (
          <p role="alert" style={{ margin: 0, padding: `0 ${INSET}px`, fontSize: 12 }}>
            {refusal}
          </p>
        )}
        <Rail commands={commands} />
      </div>
    );
  }
  return SourceEditedView;
}

/**
 * Declare the whole view of a plugin whose content is one text asset edited
 * in the source editor: `{ url }` content and Map content of at least
 * `{ open }`.
 */
export function defineSourceEditedView<
  const K extends string,
  C extends { readonly url: AssetRef },
  M extends { readonly open: boolean },
  D = string,
>(
  plugin: ResourcePlugin<C, M> & { readonly kind: K },
  inputs: SourceEdited<D>,
): PluginView<C, M> & { readonly kind: K } {
  // Created from the Command Dock as the plugin's new content, where it may be created empty.
  const { newContent } = plugin;
  const creates: Creation<C>[] = [];
  if (newContent !== undefined) {
    creates.push({
      from: 'dock',
      run: async (host) => {
        await host.create([{ content: newContent }]);
      },
    });
  }
  const View =
    inputs.draw === undefined
      ? sourceEditedView<C, M, string>({
          kindName: plugin.name,
          words: inputs,
          drawer: { atOnce: (text) => text },
          Drawn: inputs.Drawn,
        })
      : sourceEditedView<C, M, D>({
          kindName: plugin.name,
          words: inputs,
          drawer: { atOnce: inputs.drawAtOnce ?? (() => undefined), draw: inputs.draw },
          Drawn: inputs.Drawn,
        });
  return definePluginView(plugin, { View, Glyph: inputs.Glyph, creates });
}
