import { describe, expect, it, vi } from 'vitest';
import type { PostgresForm, StartScreen } from '../src/components/StartWindow';
import type { NewSpaceForm } from '../src/components/start-form';
import {
  NEEDS_PASSWORD,
  applyOpened,
  applyRemoved,
  firstPostgresField,
  placeOf,
  recentsWithout,
  screenAfterOpening,
  screenAfterOpeningCreated,
  withProblem,
  withoutRecent,
  type Loaded,
} from '../src/components/start-recent';
import type { RecentPlace, RecentSpace } from '../src/start-shell';

const database: RecentSpace = {
  kind: 'postgres',
  title: 'Deck',
  folder: 'postgres://ada@db.example/deck',
};
const folder: RecentSpace = { kind: 'folder', title: 'Deck', folder: '/home/ada/Deck' };
const sqlite: RecentSpace = { kind: 'sqlite', title: 'Deck', folder: '/home/ada/Deck' };

const form = (url: string): PostgresForm => ({
  url,
  password: '',
  refusal: null,
  connecting: false,
});

describe('the Start window’s decisions about Recent', () => {
  it('names a recent Space by its kind and where it is', () => {
    expect(placeOf(database)).toEqual({ kind: 'postgres', folder: database.folder });
  });

  it('asks for the password of a database the shell found none for, on its URL', () => {
    expect(
      screenAfterOpening({ screen: 'start' }, { of: 'needs-password', url: database.folder }),
    ).toEqual({
      screen: 'postgres',
      form: { url: database.folder, password: '', refusal: NEEDS_PASSWORD, connecting: false },
    });
  });

  it('keeps the screen when the shell opened the Space', () => {
    const start: StartScreen = { screen: 'start' };

    expect(screenAfterOpening(start, null)).toBe(start);
  });

  it('keeps a screen the person has moved on to before the shell answered', () => {
    const postgres: StartScreen = { screen: 'postgres', form: form('') };

    expect(screenAfterOpening(postgres, { of: 'needs-password', url: database.folder })).toBe(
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

    expect(screenAfterOpeningCreated(notOpened, created, gone)).toEqual({
      screen: 'new',
      form: {
        ...newSpace,
        notCreated: { of: 'created-gone', folder: created, reason: gone.reason },
      },
    });
    expect(screenAfterOpeningCreated(notOpened, '/elsewhere', gone)).toBe(notOpened);
    expect(screenAfterOpeningCreated(notOpened, created, null)).toBe(notOpened);
    const start: StartScreen = { screen: 'start' };
    expect(screenAfterOpeningCreated(start, created, gone)).toBe(start);
  });

  it('keeps the screen when the shell says a recent folder is gone', () => {
    const start: StartScreen = { screen: 'start' };

    expect(screenAfterOpening(start, { of: 'gone', reason: 'This folder holds no Space.' })).toBe(
      start,
    );
  });

  it('draws nothing new for a Space the shell opened', () => {
    const setView = vi.fn();
    const setLoaded = vi.fn();

    applyOpened(placeOf(folder), null, setView, setLoaded);

    expect(setView).not.toHaveBeenCalled();
    expect(setLoaded).not.toHaveBeenCalled();
  });

  it('draws the password form from the screen shown when the shell asks for one', () => {
    let screen: StartScreen = { screen: 'start' };

    applyOpened(
      placeOf(database),
      { of: 'needs-password', url: database.folder },
      (update) => {
        screen = update(screen);
      },
      () => undefined,
    );

    expect(screen).toEqual(
      screenAfterOpening({ screen: 'start' }, { of: 'needs-password', url: database.folder }),
    );
  });

  it('marks a recent folder the shell found gone with why, offering Remove', () => {
    let loaded: Loaded = { state: 'ready', recents: [folder, sqlite] };

    applyOpened(
      placeOf(folder),
      { of: 'gone', reason: 'This folder holds no Space.' },
      () => undefined,
      (update) => {
        loaded = update(loaded);
      },
    );

    expect(loaded).toEqual({
      state: 'ready',
      recents: [
        { ...folder, problem: { kind: 'gone', reason: 'This folder holds no Space.' } },
        sqlite,
      ],
    });
  });

  it('marks nothing before Recent has loaded', () => {
    const loading: Loaded = { state: 'loading' };

    expect(withProblem(loading, placeOf(folder), 'gone')).toBe(loading);
  });

  it('removes only the Space of that kind at that place', () => {
    const loaded: Loaded = { state: 'ready', recents: [folder, sqlite, database] };

    expect(withoutRecent(loaded, placeOf(folder))).toEqual({
      state: 'ready',
      recents: [sqlite, database],
    });
  });

  it('leaves out of the shell’s recent Spaces each place removed while it answered', () => {
    expect(
      recentsWithout([folder, sqlite, database], [placeOf(folder), placeOf(database)]),
    ).toEqual([sqlite]);
    expect(recentsWithout([folder, sqlite], [])).toEqual([folder, sqlite]);
  });

  it('removes an entry once the shell has kept its removal, remembering it', () => {
    let loaded: Loaded = { state: 'ready', recents: [folder, sqlite] };
    const remembered: RecentPlace[] = [];

    applyRemoved(
      true,
      placeOf(folder),
      (place) => remembered.push(place),
      (update) => {
        loaded = update(loaded);
      },
    );

    expect(loaded).toEqual({ state: 'ready', recents: [sqlite] });
    expect(remembered).toEqual([placeOf(folder)]);
  });

  it('keeps an entry whose removal the shell did not keep', () => {
    const remember = vi.fn();
    const setLoaded = vi.fn();

    applyRemoved(false, placeOf(folder), remember, setLoaded);

    expect(remember).not.toHaveBeenCalled();
    expect(setLoaded).not.toHaveBeenCalled();
  });

  it('removes nothing before Recent has loaded', () => {
    const loading: Loaded = { state: 'loading' };
    const failed: Loaded = { state: 'failed', reason: 'gone' };

    expect(withoutRecent(loading, placeOf(folder))).toBe(loading);
    expect(withoutRecent(failed, placeOf(folder))).toBe(failed);
  });

  it('focuses the URL on an empty form and the password on a recent database’s URL', () => {
    expect(firstPostgresField(form(''))).toBe('url');
    expect(firstPostgresField(form(database.folder))).toBe('password');
  });
});
