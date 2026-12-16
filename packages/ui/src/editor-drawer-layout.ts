/**
 * What the Editor Pane decides about its side, width and room, with no React
 * (ADR 0184): what it remembers and where, when its container is too narrow to
 * share, and what follows from each. `EditorPane.tsx` draws what these
 * answer.
 */

/** The edge of its container the Editor Pane is docked to. */
export type EditorDrawerSide = 'left' | 'right';

/** The Editor Pane's resizable panel element and the edge it is docked to. */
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
 * Where the Editor Pane remembers its side and width: the browser's storage,
 * never the Space, because looking is not authoring (ADR 0028, ADR 0192).
 */
export type EditorDrawerStorage = Pick<Storage, 'getItem' | 'setItem'>;

const SIDE_KEY = 'infinity-cube.editor-drawer.side';
const WIDTH_KEY = 'infinity-cube.editor-drawer.width';

const HEIGHT_KEY = 'infinity-cube.editor-pane.height';
const NARROW = 640;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 160;
type Size = number | '40%';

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

function remembered(storage: EditorDrawerStorage | null, key: string, minimum: number): Size {
  const size = Number(read(storage, key));
  return Number.isFinite(size) && size >= minimum ? Math.round(size) : '40%';
}
export const rememberedWidth = (storage: EditorDrawerStorage | null) =>
  remembered(storage, WIDTH_KEY, MIN_WIDTH);
export const rememberedHeight = (storage: EditorDrawerStorage | null) =>
  remembered(storage, HEIGHT_KEY, MIN_HEIGHT);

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

const rememberSize =
  (key: string) =>
  (
    storage: EditorDrawerStorage | null,
    byAuthor: boolean,
    pixels: number | undefined,
    current: Size,
  ): Size => {
    if (!byAuthor || pixels === undefined) return current;
    const size = Math.round(pixels);
    write(storage, key, String(size));
    return size;
  };
export const rememberWidth = rememberSize(WIDTH_KEY);
export const rememberHeight = rememberSize(HEIGHT_KEY);

export const watchNarrow = (
  container: HTMLElement | null,
  onChange: (narrow: boolean) => void,
): (() => void) | undefined => {
  if (container === null) return undefined;
  const measure = (): void => onChange(container.clientWidth > 0 && container.clientWidth < NARROW);
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(container);
  return () => observer.disconnect();
};

export function editorSplit(
  open: boolean,
  narrow: boolean,
  side: EditorDrawerSide,
  width: Size,
  height: Size,
) {
  const left = !narrow && side === 'left';
  return {
    className: left ? 'flex-row-reverse!' : undefined,
    orientation: narrow ? ('vertical' as const) : ('horizontal' as const),
    mapMinimum: open ? (narrow ? '30%' : 300) : 0,
    handleKey: left ? 'left' : 'right',
    panelSuffix: narrow ? '-bottom' : '-editor',
    size: narrow ? height : width,
    minimum: narrow ? MIN_HEIGHT : MIN_WIDTH,
    remember: narrow ? rememberHeight : rememberWidth,
  };
}

export function paneDimension<T>(narrow: boolean, width: T, height: T): T {
  return narrow ? height : width;
}
