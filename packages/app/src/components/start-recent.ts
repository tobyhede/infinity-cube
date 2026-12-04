import type { RecentOpened, RecentDataSource, RecentSpace } from '../start-shell';
import type { PostgresForm, StartScreen } from './StartWindow';

/** The Start window's decisions about Recent, outside React. */

/** Why the PostgreSQL form opened on a recent database's URL. */
export const NEEDS_PASSWORD = 'This database needs its password. Enter it to connect.';

/** What the page holds of the shell's answer to what to draw. */
export type Loaded =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly reason: string }
  | { readonly state: 'ready'; readonly recents: readonly RecentSpace[] };

/** What names a recent Space to the shell. */
export const dataSourceOf = ({ kind, location }: RecentSpace): RecentDataSource => ({
  kind,
  location,
});

const sameDataSource = (recent: RecentSpace, dataSource: RecentDataSource): boolean =>
  recent.kind === dataSource.kind && recent.location === dataSource.location;

/**
 * The screen after the shell answers opening a recent Space: the PostgreSQL
 * form on the database's URL, asking for its password, when the shell found
 * none and the start screen is still shown; otherwise the screen unchanged.
 */
export const screenAfterRecentOpen = (current: StartScreen, opened: RecentOpened): StartScreen =>
  opened?.of === 'needs-password' && current.screen === 'start'
    ? {
        screen: 'postgres',
        form: { url: opened.url, password: '', refusal: NEEDS_PASSWORD, connecting: false },
      }
    : current;

/** What a recent Space that did not open shows beside its entry. */
export type RecentProblem = NonNullable<RecentSpace['problem']>;

/**
 * Why a recent database that needs its password is marked, when the shell
 * said so after the start screen gave way to another: Try again asks for the
 * password once the start screen shows.
 */
export const NEEDS_PASSWORD_LATER = 'This database needs its password. Try again to enter it.';

/** A recent Space the page marked with why it did not open. */
export interface Marked {
  readonly dataSource: RecentDataSource;
  readonly problem: RecentProblem;
}

/** The shell can rediscover a missing folder. Only the page knows a password was requested. */
export const marksForReload = (marks: readonly Marked[], before: number): readonly Marked[] =>
  marks.filter((mark, index) => index >= before || mark.problem.kind === 'failed');

/** `recents` with the Space at `dataSource` marked with `problem`. */
const marked = (
  recents: readonly RecentSpace[],
  { dataSource, problem }: Marked,
): readonly RecentSpace[] =>
  recents.map((recent) => (sameDataSource(recent, dataSource) ? { ...recent, problem } : recent));

/**
 * Recent with the Space at `dataSource` marked with `problem`, so it says why and
 * offers Remove, once it has loaded.
 */
export const withProblem = (
  loaded: Loaded,
  dataSource: RecentDataSource,
  problem: RecentProblem,
): Loaded =>
  loaded.state === 'ready'
    ? { state: 'ready', recents: marked(loaded.recents, { dataSource, problem }) }
    : loaded;

/** Where the page applies the shell's answer to opening a recent Space. */
export interface OpenedOutlets {
  /** The screen shown now. */
  readonly screen: () => StartScreen;
  readonly setView: (update: (current: StartScreen) => StartScreen) => void;
  readonly setLoaded: (update: (current: Loaded) => Loaded) => void;
  /** Remember a mark, so an answer to an earlier request for Recent keeps it. */
  readonly mark: (mark: Marked) => void;
}

/**
 * Why the Space the shell answered `opened` for did not open, to mark its
 * entry with, or `null` when the password form asks for its password: a
 * database that needs one while the start screen shows.
 */
const problemOf = (
  screen: StartScreen,
  opened: NonNullable<RecentOpened>,
): RecentProblem | null => {
  if (opened.of === 'gone') return { kind: 'gone', reason: opened.reason };
  if (opened.of === 'failed') return { kind: 'failed', reason: opened.reason };
  return screen.screen === 'start' ? null : { kind: 'failed', reason: NEEDS_PASSWORD_LATER };
};

/**
 * Apply the shell's answer to opening the recent Space at `dataSource`: the
 * password form when it asks for a password and the start screen shows; the
 * entry marked gone when its folder is gone or holds no Space; the entry
 * marked with why and Try again when the page could not ask the shell or
 * read its answer; or, when it
 * asks for a password after the person moved on, the entry marked with Try
 * again, so the answer is not lost. A Space that opened leaves the page as
 * it is.
 */
export const applyOpened = (
  dataSource: RecentDataSource,
  opened: RecentOpened,
  outlets: OpenedOutlets,
): void => {
  if (opened === null) return;
  const problem = problemOf(outlets.screen(), opened);
  if (problem === null) {
    outlets.setView((current) => screenAfterRecentOpen(current, opened));
    return;
  }
  outlets.mark({ dataSource, problem });
  outlets.setLoaded((current) => withProblem(current, dataSource, problem));
};

/**
 * The screen after the shell answers Open Folder… on the Space written to
 * `folder` and not opened: the New Space form saying why when the folder has
 * since gone or holds no Space, while that form still offers it; otherwise
 * the screen unchanged. Recent may not hold the folder, so its entry alone
 * would show nothing.
 */
export const screenAfterCreatedFolderOpen = (
  current: StartScreen,
  folder: string,
  opened: RecentOpened,
): StartScreen =>
  opened?.of === 'gone' &&
  current.screen === 'new' &&
  current.form.notCreated?.of === 'not-opened' &&
  current.form.notCreated.folder === folder
    ? {
        screen: 'new',
        form: {
          ...current.form,
          notCreated: { of: 'created-gone', folder, reason: opened.reason },
        },
      }
    : current;

/**
 * Apply the shell's answer to Open Folder… on the Space written to `folder`
 * and not opened: as for a recent Space (`applyOpened`), and the New Space
 * form saying why when the folder has gone (`screenAfterCreatedFolderOpen`).
 * A Space that opened leaves the page as it is, as the shell closes this
 * window.
 */
export const applyOpenedCreated = (
  folder: string,
  opened: RecentOpened,
  outlets: OpenedOutlets,
): void => {
  if (opened === null) return;
  applyOpened({ kind: 'folder', location: folder }, opened, outlets);
  outlets.setView((current) => screenAfterCreatedFolderOpen(current, folder, opened));
};

/**
 * The shell's recent Spaces without those removed while it answered, so an
 * answer to a request made before a Remove does not bring the entry back.
 */
export const recentsWithout = (
  recents: readonly RecentSpace[],
  removed: readonly RecentDataSource[],
): readonly RecentSpace[] =>
  recents.filter((kept) => !removed.some((dataSource) => sameDataSource(kept, dataSource)));

/**
 * Recent as the shell answered it, without the Spaces removed and with the
 * marks made while it answered, so an answer to a request made before a
 * Remove, or before a Space was found gone, neither brings the entry back
 * nor loses why it did not open.
 */
export const loadedFrom = (
  recents: readonly RecentSpace[],
  removed: readonly RecentDataSource[],
  marks: readonly Marked[],
): Loaded => ({
  state: 'ready',
  recents: marks.reduce(marked, recentsWithout(recents, removed)),
});

/**
 * Apply the shell's answer to removing the recent Space at `dataSource`: once the
 * shell has kept the removal, which takes effect only then (ADR 0189),
 * `remember` it, so a later answer to an earlier request leaves it out, and
 * take it out of Recent through `setLoaded`; otherwise keep it.
 */
export const applyRemoved = (
  kept: boolean,
  dataSource: RecentDataSource,
  remember: (dataSource: RecentDataSource) => void,
  setLoaded: (update: (current: Loaded) => Loaded) => void,
): void => {
  if (!kept) return;
  remember(dataSource);
  setLoaded((current) => withoutRecent(current, dataSource));
};

/** Recent without the removed Space, once it has loaded. */
export const withoutRecent = (loaded: Loaded, dataSource: RecentDataSource): Loaded =>
  loaded.state === 'ready'
    ? { state: 'ready', recents: recentsWithout(loaded.recents, [dataSource]) }
    : loaded;

/**
 * The PostgreSQL form's field to focus when it opens: the password when it
 * opens on a recent database's URL, as that is what is left to type, or else
 * the URL.
 */
export const firstPostgresField = (form: PostgresForm): 'url' | 'password' =>
  form.url === '' ? 'url' : 'password';
