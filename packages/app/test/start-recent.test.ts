import { describe, expect, it, vi } from 'vitest';
import type { PostgresForm, StartScreen } from '../src/components/StartWindow';
import type { NewSpaceForm } from '../src/components/start-form';
import {
  NEEDS_PASSWORD,
  NEEDS_PASSWORD_LATER,
  applyOpened,
  applyOpenedCreated,
  applyRemoved,
  firstPostgresField,
  loadedFrom,
  marksForReload,
  dataSourceOf,
  recentsWithout,
  screenAfterRecentOpen,
  screenAfterCreatedFolderOpen,
  withProblem,
  withoutRecent,
  type Loaded,
  type Marked,
  type OpenedOutlets,
} from '../src/components/start-recent';
import type { RecentDataSource, RecentSpace } from '../src/start-shell';

const database: RecentSpace = {
  kind: 'postgres',
  title: 'Deck',
  location: 'postgres://ada@db.example/deck',
};
const folder: RecentSpace = { kind: 'folder', title: 'Deck', location: '/home/ada/Deck' };
const sqlite: RecentSpace = { kind: 'sqlite', title: 'Deck', location: '/home/ada/Deck' };

const form = (url: string): PostgresForm => ({
  url,
  password: '',
  refusal: null,
  connecting: false,
});

/** A page showing `shown`, holding `loaded`, that records what it was handed. */
const page = (shown: StartScreen, loaded: Loaded) => {
  const marks: Marked[] = [];
  const state = { screen: shown, loaded, marks };
  const outlets: OpenedOutlets = {
    screen: () => state.screen,
    setView: (update) => {
      state.screen = update(state.screen);
    },
    setLoaded: (update) => {
      state.loaded = update(state.loaded);
    },
    mark: (mark) => {
      state.marks.push(mark);
    },
  };
  return { state, outlets };
};

describe('the Start window’s decisions about Recent', () => {
  it('keeps a password request through a later reload and takes newer folder marks', () => {
    const password = {
      dataSource: dataSourceOf(database),
      problem: { kind: 'failed', reason: NEEDS_PASSWORD_LATER },
    } as const;
    const missing = {
      dataSource: dataSourceOf(folder),
      problem: { kind: 'gone', reason: 'Folder moved' },
    } as const;
    expect(marksForReload([password, missing, missing], 2)).toEqual([password, missing]);
  });

  it('names a recent Space by its kind and where it is', () => {
    expect(dataSourceOf(database)).toEqual({ kind: 'postgres', location: database.location });
  });

  it('asks for the password of a database the shell found none for, on its URL', () => {
    expect(
      screenAfterRecentOpen({ screen: 'start' }, { of: 'needs-password', url: database.location }),
    ).toEqual({
      screen: 'postgres',
      form: { url: database.location, password: '', refusal: NEEDS_PASSWORD, connecting: false },
    });
  });

  it('keeps the screen when the shell opened the Space', () => {
    const start: StartScreen = { screen: 'start' };

    expect(screenAfterRecentOpen(start, null)).toBe(start);
  });

  it('keeps a screen the person has moved on to before the shell answered', () => {
    const postgres: StartScreen = { screen: 'postgres', form: form('') };

    expect(screenAfterRecentOpen(postgres, { of: 'needs-password', url: database.location })).toBe(
      postgres,
    );
  });

  it('says on the New Space form why the folder of a Space written and not opened did not open', () => {
    const created = '/home/ada/Documents/untitled-space';
    const newSpace: NewSpaceForm = {
      location: '/home/ada/Documents',
      name: 'Untitled Space',
      separator: '/',
      notCreated: { of: 'not-opened', folder: created, detail: 'Could not open it' },
    };
    const notOpened: StartScreen = { screen: 'new', form: newSpace };
    const gone = { of: 'gone', reason: 'This folder holds no Space.' } as const;

    expect(screenAfterCreatedFolderOpen(notOpened, created, gone)).toEqual({
      screen: 'new',
      form: {
        ...newSpace,
        notCreated: { of: 'created-gone', folder: created, reason: gone.reason },
      },
    });
    expect(screenAfterCreatedFolderOpen(notOpened, '/elsewhere', gone)).toBe(notOpened);
    expect(screenAfterCreatedFolderOpen(notOpened, created, null)).toBe(notOpened);
    const start: StartScreen = { screen: 'start' };
    expect(screenAfterCreatedFolderOpen(start, created, gone)).toBe(start);
  });

  it('keeps the screen when the shell says a recent folder is gone', () => {
    const start: StartScreen = { screen: 'start' };

    expect(
      screenAfterRecentOpen(start, { of: 'gone', reason: 'This folder holds no Space.' }),
    ).toBe(start);
  });

  it('draws nothing new for a Space the shell opened', () => {
    const start: StartScreen = { screen: 'start' };
    const loaded: Loaded = { state: 'ready', recents: [folder] };
    const { state, outlets } = page(start, loaded);

    applyOpened(dataSourceOf(folder), null, outlets);

    expect(state).toEqual({ screen: start, loaded, marks: [] });
  });

  it('draws the password form from the screen shown when the shell asks for one', () => {
    const loaded: Loaded = { state: 'ready', recents: [database] };
    const { state, outlets } = page({ screen: 'start' }, loaded);

    applyOpened(dataSourceOf(database), { of: 'needs-password', url: database.location }, outlets);

    expect(state.screen).toEqual(
      screenAfterRecentOpen({ screen: 'start' }, { of: 'needs-password', url: database.location }),
    );
    expect(state.loaded).toBe(loaded);
    expect(state.marks).toEqual([]);
  });

  it('marks a recent database that needs its password, offering Try again, when the person has moved on', () => {
    const newSpace: StartScreen = {
      screen: 'new',
      form: { location: '/home/ada', name: 'Untitled Space', separator: '/', notCreated: null },
    };
    const { state, outlets } = page(newSpace, { state: 'ready', recents: [database, folder] });

    applyOpened(dataSourceOf(database), { of: 'needs-password', url: database.location }, outlets);

    const problem = { kind: 'failed', reason: NEEDS_PASSWORD_LATER } as const;
    expect(state.screen).toBe(newSpace);
    expect(state.loaded).toEqual({ state: 'ready', recents: [{ ...database, problem }, folder] });
    expect(state.marks).toEqual([{ dataSource: dataSourceOf(database), problem }]);
  });

  it('marks a recent folder the shell found gone with why, offering Remove', () => {
    const start: StartScreen = { screen: 'start' };
    const { state, outlets } = page(start, { state: 'ready', recents: [folder, sqlite] });

    applyOpened(
      dataSourceOf(folder),
      { of: 'gone', reason: 'This folder holds no Space.' },
      outlets,
    );

    const problem = { kind: 'gone', reason: 'This folder holds no Space.' } as const;
    expect(state.screen).toBe(start);
    expect(state.loaded).toEqual({ state: 'ready', recents: [{ ...folder, problem }, sqlite] });
    expect(state.marks).toEqual([{ dataSource: dataSourceOf(folder), problem }]);
  });

  it('marks a recent Space the page could not ask the shell to open with why, offering Try again', () => {
    const start: StartScreen = { screen: 'start' };
    const { state, outlets } = page(start, { state: 'ready', recents: [folder, sqlite] });
    const reason = 'The Space did not open: command start_open_recent not allowed';

    applyOpened(dataSourceOf(sqlite), { of: 'failed', reason }, outlets);

    const problem = { kind: 'failed', reason } as const;
    expect(state.screen).toBe(start);
    expect(state.loaded).toEqual({ state: 'ready', recents: [folder, { ...sqlite, problem }] });
    expect(state.marks).toEqual([{ dataSource: dataSourceOf(sqlite), problem }]);
  });

  it('changes nothing for a Space written and not opened that Open Folder… then opened', () => {
    const start: StartScreen = { screen: 'start' };
    const loaded: Loaded = { state: 'ready', recents: [folder] };
    const { state, outlets } = page(start, loaded);
    let updates = 0;

    applyOpenedCreated(folder.location, null, {
      ...outlets,
      setView: () => {
        updates += 1;
      },
      setLoaded: () => {
        updates += 1;
      },
    });

    expect(updates).toBe(0);
    expect(state).toEqual({ screen: start, loaded, marks: [] });
  });

  it('marks nothing before Recent has loaded', () => {
    const loading: Loaded = { state: 'loading' };

    expect(withProblem(loading, dataSourceOf(folder), { kind: 'gone', reason: 'gone' })).toBe(
      loading,
    );
  });

  it('keeps on the shell’s recent Spaces each mark made while it answered, and leaves out each removal', () => {
    const gone = { kind: 'gone', reason: 'This folder holds no Space.' } as const;

    expect(
      loadedFrom(
        [folder, sqlite, database],
        [dataSourceOf(database)],
        [{ dataSource: dataSourceOf(folder), problem: gone }],
      ),
    ).toEqual({ state: 'ready', recents: [{ ...folder, problem: gone }, sqlite] });
    expect(loadedFrom([folder], [], [])).toEqual({ state: 'ready', recents: [folder] });
  });

  it('removes only the Space of that kind at that location', () => {
    const loaded: Loaded = { state: 'ready', recents: [folder, sqlite, database] };

    expect(withoutRecent(loaded, dataSourceOf(folder))).toEqual({
      state: 'ready',
      recents: [sqlite, database],
    });
  });

  it('leaves out of the shell’s recent Spaces each Data source removed while it answered', () => {
    expect(
      recentsWithout([folder, sqlite, database], [dataSourceOf(folder), dataSourceOf(database)]),
    ).toEqual([sqlite]);
    expect(recentsWithout([folder, sqlite], [])).toEqual([folder, sqlite]);
  });

  it('removes an entry once the shell has kept its removal, remembering it', () => {
    let loaded: Loaded = { state: 'ready', recents: [folder, sqlite] };
    const remembered: RecentDataSource[] = [];

    applyRemoved(
      true,
      dataSourceOf(folder),
      (dataSource) => remembered.push(dataSource),
      (update) => {
        loaded = update(loaded);
      },
    );

    expect(loaded).toEqual({ state: 'ready', recents: [sqlite] });
    expect(remembered).toEqual([dataSourceOf(folder)]);
  });

  it('keeps an entry whose removal the shell did not keep', () => {
    const remember = vi.fn();
    const setLoaded = vi.fn();

    applyRemoved(false, dataSourceOf(folder), remember, setLoaded);

    expect(remember).not.toHaveBeenCalled();
    expect(setLoaded).not.toHaveBeenCalled();
  });

  it('removes nothing before Recent has loaded', () => {
    const loading: Loaded = { state: 'loading' };
    const failed: Loaded = { state: 'failed', reason: 'gone' };

    expect(withoutRecent(loading, dataSourceOf(folder))).toBe(loading);
    expect(withoutRecent(failed, dataSourceOf(folder))).toBe(failed);
  });

  it('focuses the URL on an empty form and the password on a recent database’s URL', () => {
    expect(firstPostgresField(form(''))).toBe('url');
    expect(firstPostgresField(form(database.location))).toBe('password');
  });
});
