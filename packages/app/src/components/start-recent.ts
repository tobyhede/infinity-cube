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
  opened !== null && current.screen === 'start'
    ? {
        screen: 'postgres',
        form: { url: opened.url, password: '', refusal: NEEDS_PASSWORD, connecting: false },
      }
    : current;

/**
 * Apply the shell's answer to opening a recent Space through `setView`, only
 * when it asks for a password: a Space that opened leaves the page as it is.
 */
export const applyOpened = (
  opened: RecentOpened,
  setView: (update: (current: StartScreen) => StartScreen) => void,
): void => {
  if (opened !== null) setView((current) => screenAfterOpening(current, opened));
};

/**
 * The shell's recent Spaces without those removed while it answered, so an
 * answer to a request made before a Remove does not bring the entry back.
 */
export const recentsWithout = (
  recents: readonly RecentSpace[],
  removed: readonly RecentPlace[],
): readonly RecentSpace[] =>
  recents.filter((kept) => !removed.some((place) => samePlace(kept, place)));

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
