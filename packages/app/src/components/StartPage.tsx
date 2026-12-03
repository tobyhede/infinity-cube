import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusFailure } from '@project/ui';
import { StartWindow, type PostgresForm, type StartScreen } from './StartWindow';
import { newSpaceFolder, type NewSpaceForm } from './start-form';
import {
  applyOpened,
  applyRemoved,
  loadedFrom,
  placeOf,
  screenAfterOpeningCreated,
  type Loaded,
  type Marked,
  type OpenedOutlets,
} from './start-recent';
import type { NewSpaceDefaults, RecentPlace, RecentSpace, StartShell } from '../start-shell';

/**
 * The desktop shell's Start window page (`start.html`, Storage ST-131): it
 * asks the shell for the recent Spaces and New Space's defaults, and hands
 * it New Space, Open Folder…, Open SQLite File…, a PostgreSQL URL and
 * password (ADR 0181), Browse…, a recent Space or its Remove, and Cancel on
 * a form a menu item opened. A recent database whose password the shell did
 * not find opens the PostgreSQL form on its URL, asking for one.
 *
 * The shell asks for a form with a fragment, `#new-space` for New Space or
 * `#postgres` for the PostgreSQL form: at load (a window opened by File ›
 * New Space… or File › Connect PostgreSQL Database…, whose Cancel closes
 * it), or later by setting it (the menu item while the start screen shows).
 */

/** The fragment that asks for the New Space form. */
export const NEW_SPACE_FRAGMENT = '#new-space';

/** The fragment that asks for the PostgreSQL form. */
export const POSTGRES_FRAGMENT = '#postgres';

const EMPTY_POSTGRES: PostgresForm = { url: '', password: '', refusal: null, connecting: false };

const formFrom = (defaults: NewSpaceDefaults): NewSpaceForm => ({
  ...defaults,
  notCreated: null,
});

const asksForForm = (): boolean => window.location.hash === NEW_SPACE_FRAGMENT;

const asksForPostgres = (): boolean => window.location.hash === POSTGRES_FRAGMENT;

/** Forget the fragment, so the shell setting it again is a change the page hears. */
const forgetFragment = (): void => {
  if (window.location.hash !== '') {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
};

export function StartPage({ shell }: { readonly shell: StartShell }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [view, setView] = useState<StartScreen>(() =>
    asksForPostgres() ? { screen: 'postgres', form: EMPTY_POSTGRES } : { screen: 'start' },
  );
  // A form the window opened on closes the window on Cancel; one reached
  // from the start screen returns to it.
  const cancelCloses = useRef(asksForForm() || asksForPostgres());
  // Whether the window opened on the New Space form, which waits for the defaults.
  const opensOnNewSpace = useRef(asksForForm());
  // Whether the person has typed a name, which Browse… then keeps.
  const nameTyped = useRef(false);
  // The latest request for the form. A newer request, Cancel and Create
  // Space each move it on, so an answer to an earlier one draws no form.
  const formRequest = useRef(0);
  const forgetFormRequests = (): void => {
    formRequest.current += 1;
  };
  // The places removed from Recent, in order, so an answer the shell gave
  // to a request made before a Remove leaves the removed entry out.
  const removed = useRef<readonly RecentPlace[]>([]);
  // The recent Spaces marked with why they did not open, in order, so an
  // answer the shell gave to a request made before a mark keeps it.
  const marks = useRef<readonly Marked[]>([]);

  /** Ask the shell what to draw, and draw the form with its defaults when `form`. */
  const load = useCallback(
    async (form: boolean): Promise<void> => {
      formRequest.current += 1;
      const request = formRequest.current;
      const removedBefore = removed.current.length;
      const marksBefore = marks.current.length;
      try {
        const answer = await shell.view();
        setLoaded(
          loadedFrom(
            answer.recents,
            removed.current.slice(removedBefore),
            marks.current.slice(marksBefore),
          ),
        );
        if (form && request === formRequest.current) {
          nameTyped.current = false;
          setView({ screen: 'new', form: formFrom(answer.newSpace) });
        }
      } catch (error) {
        // A request for the form that Cancel, Create Space or a newer request
        // has passed over fails as quietly as it would have answered.
        if (form && request !== formRequest.current) return;
        setLoaded({ state: 'failed', reason: String(error) });
      }
    },
    [shell],
  );
  const showForm = useCallback(() => void load(true), [load]);

  useEffect(() => {
    void load(opensOnNewSpace.current);
  }, [load]);

  // What the hash listener reads, kept current after each render.
  const shown = useRef(view);
  useEffect(() => {
    shown.current = view;
  }, [view]);

  useEffect(() => {
    const heard = (): void => {
      if (shown.current.screen !== 'start') return;
      if (asksForForm()) showForm();
      if (asksForPostgres()) setView({ screen: 'postgres', form: EMPTY_POSTGRES });
    };
    window.addEventListener('hashchange', heard);
    return () => window.removeEventListener('hashchange', heard);
  }, [showForm]);

  if (loaded.state === 'loading') return null;
  if (loaded.state === 'failed') {
    return (
      <main className="flex min-h-screen bg-card">
        <StatusFailure
          title="The Start window couldn’t load"
          detail={loaded.reason}
          detailLabel="Why the Start window could not load"
          className="w-full"
        />
      </main>
    );
  }

  const form = view.screen === 'new' ? view.form : null;
  const editForm = (next: Partial<NewSpaceForm>): void => {
    if (form !== null) setView({ screen: 'new', form: { ...form, ...next } });
  };

  const cancel = (): void => {
    forgetFormRequests();
    if (cancelCloses.current) {
      shell.close();
      return;
    }
    forgetFragment();
    setView({ screen: 'start' });
  };

  const browse = (): void => {
    if (form === null) return;
    shell.browse(form.location).then(
      (chosen) => {
        if (chosen === null) return;
        setView((current) =>
          current.screen === 'new'
            ? {
                screen: 'new',
                form: {
                  ...current.form,
                  location: chosen.location,
                  separator: chosen.separator,
                  name: nameTyped.current ? current.form.name : chosen.name,
                  notCreated: null,
                },
              }
            : current,
        );
      },
      // An invoke the shell refused chose no Location: the form stays as it is.
      () => undefined,
    );
  };

  const connect = (): void => {
    if (view.screen !== 'postgres') return;
    const { url, password } = view.form;
    setView({ screen: 'postgres', form: { ...view.form, refusal: null, connecting: true } });
    void shell.connectPostgres(url, password).then((refusal) => {
      // Answered nothing: its window opened, and the shell closes this one.
      if (refusal === null) return;
      setView((current) =>
        current.screen === 'postgres' && current.form.connecting
          ? { screen: 'postgres', form: { ...current.form, refusal, connecting: false } }
          : current,
      );
    });
  };

  const outlets: OpenedOutlets = {
    screen: () => shown.current,
    setView,
    setLoaded,
    mark: (mark) => {
      marks.current = [...marks.current, mark];
    },
  };

  const openRecent = (place: RecentPlace): void => {
    void shell.openRecent(place).then((opened) => applyOpened(place, opened, outlets));
  };

  // Open Folder… on a Space written and not opened: a folder gone since
  // says why on the form, as Recent may not list it.
  const openCreated = (folder: string): void => {
    const place: RecentPlace = { kind: 'folder', folder };
    // Opened: the shell closes this window, and neither call changes the page.
    void shell.openRecent(place).then((opened) => {
      applyOpened(place, opened, outlets);
      setView((current) => screenAfterOpeningCreated(current, folder, opened));
    });
  };

  // A removal takes effect once the shell has kept it (ADR 0189).
  const removeRecent = (recent: RecentSpace): void => {
    const place = placeOf(recent);
    void shell.removeRecent(place).then((kept) =>
      applyRemoved(
        kept,
        place,
        (gone) => {
          removed.current = [...removed.current, gone];
        },
        setLoaded,
      ),
    );
  };

  const create = (): void => {
    if (form === null) return;
    forgetFormRequests();
    setView({ screen: 'opening', title: form.name, folder: newSpaceFolder(form) });
    void shell.createSpace(form.location, form.name).then((notCreated) => {
      if (notCreated === null) return;
      setView({ screen: 'new', form: { ...form, notCreated } });
    });
  };

  return (
    <StartWindow
      view={view}
      recents={loaded.recents}
      onNewSpace={showForm}
      onOpenFolder={() => shell.openFolder()}
      onOpenSqliteFile={() => shell.openSqliteFile()}
      onShowPostgres={() => setView({ screen: 'postgres', form: EMPTY_POSTGRES })}
      onPostgresChange={(next) =>
        setView((current) =>
          current.screen === 'postgres'
            ? { screen: 'postgres', form: { ...current.form, ...next, refusal: null } }
            : current,
        )
      }
      onConnect={connect}
      onOpenRecent={(recent) => openRecent(placeOf(recent))}
      onRemoveRecent={removeRecent}
      onNameChange={(name) => {
        nameTyped.current = true;
        editForm({ name, notCreated: null });
      }}
      onBrowse={browse}
      onOpenCreated={openCreated}
      onCreate={create}
      onCancel={cancel}
    />
  );
}
