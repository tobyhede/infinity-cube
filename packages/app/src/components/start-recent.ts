import type { RecentOpened, RecentPlace, RecentSpace } from '../start-shell';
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
export const placeOf = ({ kind, folder }: RecentSpace): RecentPlace => ({ kind, folder });

const samePlace = (recent: RecentSpace, place: RecentPlace): boolean =>
  recent.kind === place.kind && recent.folder === place.folder;

/**
 * The screen after the shell answers opening a recent Space: the PostgreSQL
 * form on the database's URL, asking for its password, when the shell found
 * none and the start screen is still shown; otherwise the screen unchanged.
 */
export const screenAfterOpening = (current: StartScreen, opened: RecentOpened): StartScreen =>
  opened?.of === 'needs-password' && current.screen === 'start'
    ? {
        screen: 'postgres',
        form: { url: opened.url, password: '', refusal: NEEDS_PASSWORD, connecting: false },
      }
    : current;

/**
 * Recent with the Space at `place` marked gone, saying `reason`, so it offers
 * Remove, once it has loaded.
 */
export const withProblem = (loaded: Loaded, place: RecentPlace, reason: string): Loaded =>
  loaded.state === 'ready'
    ? {
        state: 'ready',
        recents: loaded.recents.map((recent) =>
          samePlace(recent, place) ? { ...recent, problem: { kind: 'gone', reason } } : recent,
        ),
      }
    : loaded;

/**
 * Apply the shell's answer to opening the recent Space at `place`: the
 * password form through `setView` when it asks for a password, or the entry
 * marked gone through `setLoaded` when its folder is gone or holds no Space.
 * A Space that opened leaves the page as it is.
 */
export const applyOpened = (
  place: RecentPlace,
  opened: RecentOpened,
  setView: (update: (current: StartScreen) => StartScreen) => void,
  setLoaded: (update: (current: Loaded) => Loaded) => void,
): void => {
  if (opened === null) return;
  if (opened.of === 'gone') {
    setLoaded((current) => withProblem(current, place, opened.reason));
    return;
  }
  setView((current) => screenAfterOpening(current, opened));
};

/**
 * The screen after the shell answers Open Folder… on the Space written to
 * `folder` and not opened: the New Space form saying why when the folder has
 * since gone or holds no Space, while that form still offers it; otherwise
 * the screen unchanged. Recent may not hold the folder, so its entry alone
 * would show nothing.
 */
export const screenAfterOpeningCreated = (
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
 * The shell's recent Spaces without those removed while it answered, so an
 * answer to a request made before a Remove does not bring the entry back.
 */
export const recentsWithout = (
  recents: readonly RecentSpace[],
  removed: readonly RecentPlace[],
): readonly RecentSpace[] =>
  recents.filter((kept) => !removed.some((place) => samePlace(kept, place)));

/**
 * Apply the shell's answer to removing the recent Space at `place`: once the
 * shell has kept the removal, which takes effect only then (ADR 0189),
 * `remember` it, so a later answer to an earlier request leaves it out, and
 * take it out of Recent through `setLoaded`; otherwise keep it.
 */
export const applyRemoved = (
  kept: boolean,
  place: RecentPlace,
  remember: (place: RecentPlace) => void,
  setLoaded: (update: (current: Loaded) => Loaded) => void,
): void => {
  if (!kept) return;
  remember(place);
  setLoaded((current) => withoutRecent(current, place));
};

/** Recent without the removed Space, once it has loaded. */
export const withoutRecent = (loaded: Loaded, place: RecentPlace): Loaded =>
  loaded.state === 'ready'
    ? { state: 'ready', recents: recentsWithout(loaded.recents, [place]) }
    : loaded;

/**
 * The PostgreSQL form's field to focus when it opens: the password when it
 * opens on a recent database's URL, as that is what is left to type, or else
 * the URL.
 */
export const firstPostgresField = (form: PostgresForm): 'url' | 'password' =>
  form.url === '' ? 'url' : 'password';
