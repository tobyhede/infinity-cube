/**
 * What the Editor Drawer decides about its side, width and room, with no React
 * (ADR 0184): what it remembers and where, when its container is too narrow to
 * share, and what follows from each. `EditorDrawer.tsx` draws what these
 * answer.
 */

/** The edge of its container the Editor Drawer is docked to. */
export type EditorDrawerSide = 'left' | 'right';

/** The Editor Drawer's resizable panel element and the edge it is docked to. */
export interface EditorDrawerFrame {
  readonly element: HTMLElement;
  readonly side: EditorDrawerSide;
}

/** Report the mounted editor panel and its docked side. */
export const reportDrawerFrame = (
  element: HTMLElement | null,
  side: EditorDrawerSide,
  report?: (frame: EditorDrawerFrame | null) => void,
): void => {
  if (element !== null) report?.({ element, side });
};

/** A mounted panel clears its last report when it leaves or its owner stops listening. */
export const clearDrawerFrameOnUnmount = (
  element: HTMLElement | null,
  clear: () => void,
): (() => void) | undefined => (element === null ? undefined : clear);

/**
 * Where the Editor Drawer remembers its side and width: the browser's storage,
 * never the Space, because looking is not authoring (ADR 0028, ADR 0192).
 */
export type EditorDrawerStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * The bands of the container the Editor Drawer stays out of, in pixels from
 * each edge. Its owner measures them: the band the Command Dock occupies on
 * the edge it is against, so the drawer is never drawn under the Dock.
 */
export interface EditorDrawerInset {
  readonly top?: number;
  readonly right?: number;
  readonly bottom?: number;
  readonly left?: number;
}

const SIDE_KEY = 'infinity-cube.editor-drawer.side';
const WIDTH_KEY = 'infinity-cube.editor-drawer.width';

const DEFAULT_WIDTH = 520;
const MIN_WIDTH = 320;
/** The strip of the container the drawer always leaves showing beside it. */
const CLEAR = 64;
/** The container width, `36rem`, under which the drawer takes all of it. */
const NARROW = 576;

const browserStorage = (): EditorDrawerStorage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/**
 * The store a drawer remembers in: the one it is given, where `null` remembers
 * nothing, or the browser's `localStorage` where the page can reach it.
 */
export const storeFor = (
  storage: EditorDrawerStorage | null | undefined,
): EditorDrawerStorage | null => (storage === undefined ? browserStorage() : storage);

const read = (storage: EditorDrawerStorage | null, key: string): string | null => {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

const write = (storage: EditorDrawerStorage | null, key: string, value: string): void => {
  try {
    storage?.setItem(key, value);
  } catch {
    // A browser that refuses the write keeps the drawer where it is for this
    // page and forgets it afterwards, which is all a preference is owed.
  }
};

/** The side last chosen, or the right where none was or what is stored names no side. */
export const rememberedSide = (storage: EditorDrawerStorage | null): EditorDrawerSide =>
  read(storage, SIDE_KEY) === 'left' ? 'left' : 'right';

/** The width last dragged to, or the default where none was or what is stored is no width. */
export const rememberedWidth = (storage: EditorDrawerStorage | null): number => {
  const width = Number(read(storage, WIDTH_KEY) ?? Number.NaN);
  return Number.isFinite(width) && width >= MIN_WIDTH ? Math.round(width) : DEFAULT_WIDTH;
};

/** The side the drawer moves to from `side`, remembered. */
export const movedFrom = (
  storage: EditorDrawerStorage | null,
  side: EditorDrawerSide,
): EditorDrawerSide => {
  const next = side === 'right' ? 'left' : 'right';
  write(storage, SIDE_KEY, next);
  return next;
};

/** What the control that moves the drawer from `side` is named. */
export const moveLabel = (side: EditorDrawerSide): string =>
  side === 'right' ? 'Dock editor on the left' : 'Dock editor on the right';

/**
 * Remember a width the author dragged to, and answer the width the drawer next
 * opens at: that one, rounded, or `current`. A layout the panels settled on
 * themselves, or one not yet measured, is not a choice and is not remembered.
 */
export const rememberWidth = (
  storage: EditorDrawerStorage | null,
  byAuthor: boolean,
  pixels: number | undefined,
  current: number,
): number => {
  if (!byAuthor || pixels === undefined) return current;
  const width = Math.round(pixels);
  write(storage, WIDTH_KEY, String(width));
  return width;
};

/**
 * Tell `onChange` whether the room `container` leaves between the insets is
 * too narrow to share, now and whenever it is resized, while the drawer is
 * open. Answers how to stop, or nothing where there is nothing to watch. It
 * needs `ResizeObserver`, as the panels the drawer is built on already do.
 */
export const watchNarrow = (
  open: boolean,
  container: HTMLElement | null,
  { left = 0, right = 0 }: EditorDrawerInset,
  onChange: (narrow: boolean) => void,
): (() => void) | undefined => {
  if (!open || container === null) return undefined;
  const measure = (): void => onChange(container.clientWidth - left - right < NARROW);
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(container);
  return () => observer.disconnect();
};

/** The sizes the two panels are held to: the drawer takes everything where the room is narrow. */
export const panelSizes = (
  narrow: boolean,
): {
  readonly clearMin: number;
  readonly clearMax: number | undefined;
  readonly editorMin: number | string;
} =>
  narrow
    ? { clearMin: 0, clearMax: 0, editorMin: '100%' }
    : { clearMin: CLEAR, clearMax: undefined, editorMin: MIN_WIDTH };

/** The edges the drawer draws a border on because an inset leaves the canvas showing past them. */
export const insetBorders = ({ top = 0, bottom = 0 }: EditorDrawerInset): string =>
  [top > 0 ? 'border-t' : '', bottom > 0 ? 'border-b' : ''].join(' ').trim();

/** The drawer's parts in the order its side puts them: the editor against that edge. */
export const inOrder = <T>(side: EditorDrawerSide, clear: T, handle: T, editor: T): readonly T[] =>
  side === 'right' ? [clear, handle, editor] : [editor, handle, clear];
