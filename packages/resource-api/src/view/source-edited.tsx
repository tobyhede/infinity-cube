import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { z } from 'zod';
import {
  isStoredAsset,
  lineFeedText,
  titleName,
  type AssetRef,
  type ResourceId,
  type ResourcePlugin,
  type Size,
} from '../domain';
import {
  BUSY_REFUSAL,
  CloseIcon,
  definePluginView,
  OpenIcon,
  Own,
  Rail,
  refusalOf,
  SourceEditor,
  Title,
  useRailBand,
  type Assets,
  type Claim,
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
 * mode: a Claim, the source editor, a draft, and four ways out (Save,
 * `Mod-Enter`, Cancel, `Escape`), Save storing the text and committing its
 * URL. A click elsewhere leaves the draft up.
 */

/** The colour scheme a Resource's rect is drawn in. */
export type SourceScheme = 'light' | 'dark';

/** Open content as far as `draw` has drawn it. */
export type SourceDrawing<D> =
  | { readonly state: 'drawing' }
  | { readonly state: 'drawn'; readonly drawn: D }
  | { readonly state: 'failed'; readonly error: unknown };

/** What a plugin draws its Open content with. */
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
  readonly names: {
    /** What the text is called, as `Markdown source`: the editor is `<source> of <Title>`. */
    readonly source: string;
    /** The note where the text cannot be read, as `This text cannot be read.` */
    readonly content: string;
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

/** The text of the asset at a URL, as far as it has been read. */
type TextAnswer =
  | { readonly state: 'read'; readonly text: string }
  | { readonly state: 'refused'; readonly refused: string };

type Text = TextAnswer | { readonly state: 'reading' };

const READING: Text = { state: 'reading' };

/** What a note says where reading the text failed rather than being refused. */
const UNREAD = 'Reading it failed.';

/** What a failed Save's status says after the plugin's words. */
const DRAFT_KEPT = 'Your draft is kept; Save again to retry.';

/** The refusal when Edit cannot read the source of a Closed Resource: the plugin's note, continued. */
const uneditable = (unreadable: string): string =>
  `${unreadable.replace(/\.$/u, '')}, so it cannot be edited.`;

/** Read source for display while Open or for editing while Closed, reusing known text. */
function useText(
  url: AssetRef,
  assets: Assets,
  known: KnownText,
  open: boolean,
  answerEdit?: (answer: TextAnswer) => void,
): Text {
  const wanted = open || answerEdit !== undefined;
  const currentEdit = useRef(answerEdit);
  useLayoutEffect(() => {
    currentEdit.current = answerEdit;
  }, [answerEdit]);
  const [read, setRead] = useState<{ readonly url: string; readonly text: Text }>(() => ({
    url,
    text: READING,
  }));
  const readAsset = assets.read;
  // A refusal answers the read that was wanted: once the text is not wanted,
  // the next time it is reads again rather than answering with that refusal.
  if (!wanted && read.text.state === 'refused') setRead({ url, text: READING });
  useLayoutEffect(() => {
    if (!wanted || known.text(url) !== undefined) return undefined;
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
  const already = known.text(url);
  if (already !== undefined) return { state: 'read', text: already };
  return read.url === url ? read.text : READING;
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
 * the text, or later, by work the plugin hands over.
 */
type Drawer<D> =
  | { readonly at: 'once'; readonly draw: (text: string) => D }
  | {
      readonly at: 'later';
      readonly atOnce: ((text: string) => D | undefined) | undefined;
      readonly draw: (text: string, at: SourceDrawAt) => Promise<D>;
    };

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

/** A drawing and the text and scheme it was drawn from. */
interface Drawn<A> {
  readonly text: string;
  readonly scheme: SourceScheme;
  readonly drawing: A;
}

const drawnFrom = <A,>(drawn: Drawn<A> | null, text: string, scheme: SourceScheme): A | null =>
  drawn !== null && drawn.text === text && drawn.scheme === scheme ? drawn.drawing : null;

const DRAWING = { state: 'drawing' } as const;

/**
 * Open content for `text` in `scheme`, or `null` while there is no text to
 * draw. A drawer that draws at once answers in the same render, as one that
 * draws later does for a text its `atOnce` answers. Otherwise it is run after the render, laid out in the element `scratch`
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
  if (text === null && failed !== null) setFailed(null);
  const keptNow = text === null ? null : drawnFrom(kept, text, scheme);
  const atOnce =
    text === null ? undefined : drawer.at === 'once' ? drawer.draw(text) : drawer.atOnce?.(text);
  const drawnAtOnce = atOnce !== undefined;
  useEffect(() => {
    if (text === null || drawer.at === 'once' || drawnAtOnce || keptNow !== null) return undefined;
    const container = scratch.current;
    if (container === null) return undefined;
    let live = true;
    const draw = async (): Promise<SourceDrawing<D>> => {
      try {
        return { state: 'drawn', drawn: await drawer.draw(text, { scheme, scratch: container }) };
      } catch (error) {
        return { state: 'failed', error };
      }
    };
    void draw().then((drawing) => {
      if (!live) return;
      const next = { text, scheme, drawing };
      if (drawing.state === 'drawn') setKept(next);
      else setFailed(next);
    });
    return () => {
      live = false;
    };
  }, [text, scheme, drawer, scratch, drawnAtOnce, keptNow]);
  if (text === null) return null;
  if (atOnce !== undefined) return { state: 'drawn', drawn: atOnce };
  return keptNow ?? drawnFrom(failed, text, scheme) ?? DRAWING;
}

/**
 * A running edit: the draft, the text it is measured against, which is the
 * text the edit began from or last Saved, and whether a Save is under way.
 */
interface Editing {
  readonly claim: Claim | undefined;
  readonly draft: string;
  readonly base: string;
  readonly saving: boolean;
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
function RailGlyph({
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

/** Lucide's `Check`. */
const SaveIcon = () => (
  <RailGlyph>
    <path d="M20 6 9 17l-5-5" />
  </RailGlyph>
);

/** Lucide's `X` at stroke width 3, as the Markdown and Mermaid rails draw it. */
const CancelIcon = () => (
  <RailGlyph strokeWidth={3}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </RailGlyph>
);

/**
 * Size a source editor with a Title row above it. The plugin's root fills
 * the inside of the Resource frame. Measure its Title at the width the
 * source needs, before the canvas changes the Resource's rect.
 */
function editorSizeWithTitle(source: Size, titleRow: HTMLElement | null, rect: Size): Size {
  const inside = titleRow?.parentElement;
  if (!titleRow || !inside) return source;
  const width = inside.clientWidth;
  const height = inside.clientHeight;
  const previousWidth = titleRow.style.width;
  titleRow.style.width = `${source.width}px`;
  const titleHeight = titleRow.scrollHeight;
  titleRow.style.width = previousWidth;
  return {
    width: source.width + (width > 0 ? rect.width - width : 0),
    height: source.height + titleHeight + (height > 0 ? rect.height - height : 0),
  };
}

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
  const { mediaType, names, Glyph } = words;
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
    const [editing, setEditing] = useState<Editing | null>(null);
    // Equal host values must not republish rail commands. See the test
    // “publishes the same rail commands when the host hands it equal content, Map content and Edit size again”.
    const latestContent = useRef(currentContent);
    const latestMap = useRef(mapValue);
    useLayoutEffect(() => {
      latestContent.current = currentContent;
      latestMap.current = mapValue;
    });
    const titleRow = useRef<HTMLDivElement>(null);
    const root = useRef<HTMLDivElement | null>(null);
    const scratch = useRef<HTMLDivElement | null>(null);
    // Only a drawing drawn later is drawn in a scheme, so only its view reads one.
    const scheme = useScheme(root, drawer.at === 'later');
    const railBand = useRailBand();

    const claim = editing?.claim;
    useEffect(() => () => claim?.release(), [claim]);

    const mayAuthor = contentCommit !== undefined && store !== undefined && takeClaim !== undefined;
    const hasEditSize = surface.editSize !== undefined;
    const startEdit = useCallback(
      (source: string) => {
        if (!mayAuthor || editing !== null) return;
        // Without an Edit size, the Claim waits for the editor to measure its suggestion.
        let held: Claim | undefined;
        if (hasEditSize) {
          held = takeClaim({ editor: {} });
          if (held === undefined) {
            setRefusal(BUSY_REFUSAL);
            return;
          }
        }
        setRefusal(null);
        // Compare with the editor’s LF line endings so an unchanged CRLF source stays untouched.
        setEditing({ draft: source, base: lineFeedText(source), saving: false, claim: held });
      },
      [mayAuthor, editing, takeClaim, hasEditSize],
    );

    const answerEdit = useCallback(
      (answer: TextAnswer) => {
        setEditRead(null);
        if (answer.state === 'refused') setRefusal(uneditable(names.content));
        else startEdit(answer.text);
      },
      [startEdit],
    );
    const resourceId = surface.resource.id;
    const readingForEdit = editRead?.url === url && editRead.resourceId === resourceId && mayAuthor;
    if (editRead !== null && !readingForEdit) setEditRead(null);
    const text = useText(url, surface.assets, known, open, readingForEdit ? answerEdit : undefined);
    const readable = text.state === 'read' ? text.text : null;
    // Open content is drawn while it is Open, and not while the draft replaces it.
    const drawing = useDrawing(editing === null && open ? readable : null, scheme, drawer, scratch);
    const mayEdit = readable !== null && mayAuthor;
    const mayEditClosed = !open && mayAuthor;
    const beginEdit = useCallback(() => {
      if (readable !== null) startEdit(readable);
      else {
        setRefusal(null);
        setEditRead({ resourceId, url });
      }
    }, [readable, startEdit, resourceId, url]);

    const suggestEditorSize = (source: Size) => {
      const suggestedSize = editorSizeWithTitle(source, titleRow.current, surface.size);
      const held = takeClaim?.({ editor: { suggestedSize } });
      if (held === undefined) {
        setRefusal(BUSY_REFUSAL);
        setEditing(null);
        return;
      }
      setEditing((now) => (now === null ? null : { ...now, claim: held }));
    };

    const end = useCallback(() => setEditing(null), []);

    const save = useCallback(() => {
      if (editing?.claim === undefined || editing.saving) return;
      if (contentCommit === undefined || store === undefined) return;
      const next = lineFeedText(editing.draft);
      if (next === editing.base) {
        end();
        return;
      }
      const saved = editing.draft;
      setEditing({ ...editing, saving: true });
      // The editor stays live while a Save runs: text typed meanwhile is a new
      // draft, which a Save that lands leaves up rather than discarding.
      const settle = (refused: string | null): void => {
        setRefusal(refused);
        setEditing((now) =>
          now === null || (refused === null && now.draft === saved)
            ? null
            : { ...now, base: refused === null ? next : now.base, saving: false },
        );
      };
      void store(new Blob([next], { type: mediaType }))
        .then((answer) => {
          if (!isStoredAsset(answer)) return answer;
          known.remember(answer, next);
          return contentCommit({ ...latestContent.current, url: answer });
        })
        .then(
          (answer) => settle(refusalOf(answer)),
          // A store or commit that fails outright, as a network failure, a
          // server error or a timeout does, keeps the draft and Save, to retry.
          () => settle(unsaved),
        );
    }, [editing, contentCommit, store, known, end]);

    const cancel = useCallback(() => {
      setRefusal(null);
      end();
    }, [end]);

    const commitOpen = useCallback(
      (opens: boolean) => {
        if (mapCommit === undefined) return;
        setRefusal(null);
        void mapCommit({ ...latestMap.current, open: opens }).then(
          (answer) => {
            const refused = refusalOf(answer);
            if (refused !== null) setRefusal(refused);
          },
          () => undefined,
        );
      },
      [mapCommit],
    );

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
      if (editing !== null) {
        return [
          ...(contentCommit === undefined || store === undefined
            ? []
            : [
                {
                  kind: 'action' as const,
                  id: 'save',
                  label: `Save Resource ${name}`,
                  icon: <SaveIcon />,
                  run: save,
                  disabled: editing.claim === undefined || editing.saving,
                  keyshortcuts: 'Meta+Enter Control+Enter',
                },
              ]),
          {
            kind: 'action',
            id: 'cancel',
            label: `Cancel editing Resource ${name}`,
            icon: <CancelIcon />,
            run: cancel,
            disabled: editing.saving,
            keyshortcuts: 'Escape',
          },
          // Keep the current Open or Close control in its place while editing.
          ...(mapCommit === undefined
            ? []
            : [{ ...openClose(!open), run: () => undefined, disabled: true }]),
        ];
      }
      const edit: RailCommand[] =
        mayEdit || mayEditClosed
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
      if (mapCommit === undefined) return edit;
      return [...edit, { ...openClose(!open), run: () => commitOpen(!open) }];
    }, [
      editing,
      contentCommit,
      store,
      name,
      save,
      cancel,
      mapCommit,
      mayEdit,
      mayEditClosed,
      beginEdit,
      open,
      commitOpen,
    ]);

    const drawnOpen = open || editing !== null;

    // Like the disabled Cancel, Escape waits for a Save under way: a Save that
    // is refused leaves its draft up.
    const escape = (): void => {
      if (editing?.saving !== true) cancel();
    };

    return (
      <div
        // Closed, the Title sits at the foot of the rect, as every Closed
        // Resource's does.
        style={
          !drawnOpen
            ? { ...fill, height: '100%', justifyContent: 'flex-end' }
            : editing !== null
              ? { ...fill, height: '100%' }
              : fill
        }
        ref={root}
        data-open={open}
        data-editing={editing !== null}
      >
        <div
          // The Title row is the rect's first child, as every Resource's is.
          ref={titleRow}
          style={{
            padding: `${railBand}px ${INSET}px ${drawnOpen ? 0 : CLOSED_FOOT}px`,
            minHeight: 0,
          }}
        >
          <Title />
        </div>
        {drawer.at === 'later' && (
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
          <div
            style={{
              position: 'relative',
              flex: 1,
              minHeight: editing === null ? undefined : 0,
              overflow: editing === null ? undefined : 'hidden',
            }}
          >
            {editing !== null ? (
              <Own>
                <SourceEditor
                  value={editing.draft}
                  onValueChange={(draft) =>
                    setEditing((now) => (now === null ? now : { ...now, draft }))
                  }
                  ariaLabel={`${names.source} of ${name}`}
                  autoFocus={editing.claim !== undefined}
                  onSuggestedSize={editing.claim === undefined ? suggestEditorSize : undefined}
                  onSave={save}
                  onCancel={escape}
                />
              </Own>
            ) : text.state === 'refused' ? (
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
        {refusal !== null && (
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
          drawer: { at: 'once', draw: (text) => text },
          Drawn: inputs.Drawn,
        })
      : sourceEditedView<C, M, D>({
          kindName: plugin.name,
          words: inputs,
          drawer: { at: 'later', atOnce: inputs.drawAtOnce, draw: inputs.draw },
          Drawn: inputs.Drawn,
        });
  return definePluginView(plugin, { View, Glyph: inputs.Glyph, creates });
}
