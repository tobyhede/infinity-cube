import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StartPage } from '../src/components/StartPage';
import type {
  NewSpaceDefaults,
  NotCreated,
  RecentOpened,
  RecentDataSource,
  RecentSpace,
  StartShell,
} from '../src/start-shell';

const DOCUMENTS: NewSpaceDefaults = {
  location: '/home/ada/Documents',
  name: 'Untitled Space',
  separator: '/',
};

/** What the page asked the shell, in order. */
type Asked =
  | { readonly kind: 'create'; readonly location: string; readonly name: string }
  | { readonly kind: 'browse'; readonly location: string }
  | { readonly kind: 'open-folder' }
  | { readonly kind: 'open-recent'; readonly dataSource: RecentDataSource }
  | { readonly kind: 'remove-recent'; readonly dataSource: RecentDataSource }
  | { readonly kind: 'open-sqlite-file' }
  | { readonly kind: 'connect-postgres'; readonly url: string; readonly password: string }
  | { readonly kind: 'close' };

/** A shell that answers as told and records what it was asked. */
function fakeShell(
  options: {
    readonly recents?: readonly RecentSpace[];
    readonly defaults?: NewSpaceDefaults;
    readonly create?: (location: string, name: string) => NotCreated | null;
    readonly browse?: NewSpaceDefaults | null;
    /** Hold each answer to `view` until `answerView` gives it. */
    readonly holdViews?: boolean;
    /** Why a database did not open; held until `finishConnect` when not given. */
    readonly connect?: (url: string, password: string) => string | null;
    /** What opening a recent Space answers; nothing when not given. */
    readonly openRecent?: (dataSource: RecentDataSource) => RecentOpened;
    /** Hold each answer to `removeRecent` until `answerRemove` gives it. */
    readonly holdRemoves?: boolean;
    /** Whether the shell keeps each removal; it does when not given. */
    readonly keepsRemoval?: boolean;
  } = {},
) {
  const asked: Asked[] = [];
  let finishCreate: ((answer: NotCreated | null) => void) | undefined;
  let finishConnect: ((answer: string | null) => void) | undefined;
  const view = { recents: options.recents ?? [], newSpace: options.defaults ?? DOCUMENTS };
  const heldViews: { readonly answer: () => void; readonly fail: () => void }[] = [];
  const heldRemoves: (() => void)[] = [];
  const shell: StartShell = {
    view: () =>
      options.holdViews === true
        ? new Promise((resolve, reject) => {
            heldViews.push({
              answer: () => resolve(view),
              fail: () => reject(new Error('The shell could not answer')),
            });
          })
        : Promise.resolve(view),
    browse: (location) => {
      asked.push({ kind: 'browse', location });
      return Promise.resolve(options.browse ?? null);
    },
    createSpace: (location, name) => {
      asked.push({ kind: 'create', location, name });
      if (options.create !== undefined) return Promise.resolve(options.create(location, name));
      return new Promise((resolve) => {
        finishCreate = resolve;
      });
    },
    openFolder: () => asked.push({ kind: 'open-folder' }),
    openRecent: (dataSource) => {
      asked.push({ kind: 'open-recent', dataSource });
      return Promise.resolve(options.openRecent?.(dataSource) ?? null);
    },
    removeRecent: (dataSource) => {
      asked.push({ kind: 'remove-recent', dataSource });
      const kept = options.keepsRemoval ?? true;
      if (options.holdRemoves !== true) return Promise.resolve(kept);
      return new Promise((resolve) => {
        heldRemoves.push(() => resolve(kept));
      });
    },
    openSqliteFile: () => asked.push({ kind: 'open-sqlite-file' }),
    connectPostgres: (url, password) => {
      asked.push({ kind: 'connect-postgres', url, password });
      if (options.connect !== undefined) return Promise.resolve(options.connect(url, password));
      return new Promise((resolve) => {
        finishConnect = resolve;
      });
    },
    close: () => asked.push({ kind: 'close' }),
  };
  return {
    shell,
    asked,
    finishCreate: (answer: NotCreated | null) => finishCreate?.(answer),
    finishConnect: async (answer: string | null) => {
      await act(async () => {
        finishConnect?.(answer);
        await Promise.resolve();
      });
    },
    /** Give the oldest held answer to `view`, or the newest. */
    answerView: async (which: 'oldest' | 'newest' = 'oldest') => {
      await act(async () => {
        (which === 'oldest' ? heldViews.shift() : heldViews.pop())?.answer();
        await Promise.resolve();
      });
    },
    /** Give the oldest held answer to `removeRecent`. */
    answerRemove: async () => {
      await act(async () => {
        heldRemoves.shift()?.();
        await Promise.resolve();
      });
    },
    /** Fail the oldest held request to `view`. */
    failView: async () => {
      await act(async () => {
        heldViews.shift()?.fail();
        await Promise.resolve();
      });
    },
  };
}

const nameField = () => screen.getByRole('textbox', { name: 'Name' });
const locationField = () => screen.getByRole('textbox', { name: 'Path' });
const createButton = () => screen.getByRole('button', { name: 'Create Space' });

afterEach(() => {
  window.history.replaceState(null, '', '/start.html');
});

describe('the Start window', () => {
  it('offers New Space and Open Folder…, and says Recent is empty when nothing is kept', async () => {
    render(<StartPage shell={fakeShell().shell} />);

    expect(await screen.findByRole('button', { name: 'New Space' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Folder…' })).toBeTruthy();
    const recent = screen.getByRole('region', { name: 'Recent Spaces' });
    expect(within(recent).getByText('No recent Spaces yet')).toBeTruthy();
    expect(within(recent).queryByRole('list')).toBeNull();
  });

  it('lists each recent Space by Title over folder, and opens one when it is chosen', async () => {
    const { shell, asked } = fakeShell({
      recents: [
        {
          kind: 'folder',
          title: 'Quarterly review',
          location: '/home/ada/Documents/Quarterly review',
        },
        { kind: 'folder', title: 'Keynote', location: '/home/ada/Keynote', open: true },
      ],
    });
    render(<StartPage shell={shell} />);

    const list = await screen.findByRole('list');
    expect(list.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(list.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Select a Space to open it',
    );
    fireEvent.click(within(list).getByRole('button', { name: /Quarterly review/u }));
    expect(
      within(list).getByRole('button', { name: 'Keynote, already open. Show its window' }),
    ).toBeTruthy();

    expect(asked).toEqual([
      {
        kind: 'open-recent',
        dataSource: { kind: 'folder', location: '/home/ada/Documents/Quarterly review' },
      },
    ]);
  });

  it('opens a recent SQLite file or PostgreSQL database by its kind', async () => {
    const { shell, asked } = fakeShell({
      recents: [
        { kind: 'sqlite', title: 'Cube', location: '/home/ada/cube.db' },
        { kind: 'postgres', title: 'Team', location: 'postgres://ada@db/team' },
      ],
    });
    render(<StartPage shell={shell} />);

    const list = await screen.findByRole('list');
    fireEvent.click(within(list).getByRole('button', { name: /Cube/u }));
    fireEvent.click(within(list).getByRole('button', { name: /Team/u }));

    await waitFor(() => {
      expect(asked).toEqual([
        { kind: 'open-recent', dataSource: { kind: 'sqlite', location: '/home/ada/cube.db' } },
        {
          kind: 'open-recent',
          dataSource: { kind: 'postgres', location: 'postgres://ada@db/team' },
        },
      ]);
    });
  });

  it('asks for the password of a recent database that needs one on the PostgreSQL form', async () => {
    const { shell, asked } = fakeShell({
      recents: [{ kind: 'postgres', title: 'Team', location: 'postgres://ada@db/team' }],
      openRecent: () => ({ of: 'needs-password', url: 'postgres://ada@db/team' }),
      connect: () => null,
    });
    render(<StartPage shell={shell} />);

    fireEvent.click(await screen.findByRole('button', { name: /Team/u }));

    const form = await screen.findByRole('form', { name: 'Connect to a PostgreSQL Database' });
    expect(within(form).getByRole('textbox', { name: 'URL' })).toHaveProperty(
      'value',
      'postgres://ada@db/team',
    );
    const password = within(form).getByLabelText('Password');
    expect(document.activeElement).toBe(password);
    expect(within(form).getByRole('alert').textContent).toBe(
      'This database needs its password. Enter it to connect.',
    );
    fireEvent.change(password, { target: { value: 'secret' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Connect' }));
    expect(asked.at(-1)).toEqual({
      kind: 'connect-postgres',
      url: 'postgres://ada@db/team',
      password: 'secret',
    });
  });

  it('removes an entry that is gone from Recent, asking the shell to forget it', async () => {
    const { shell, asked } = fakeShell({
      recents: [
        {
          kind: 'folder',
          title: 'Moved',
          location: '/home/ada/moved',
          problem: { kind: 'gone', reason: 'This folder is no longer there.' },
        },
        { kind: 'folder', title: 'Kept', location: '/home/ada/kept' },
      ],
    });
    render(<StartPage shell={shell} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Moved from recent Spaces' }));

    expect(asked).toEqual([
      { kind: 'remove-recent', dataSource: { kind: 'folder', location: '/home/ada/moved' } },
    ]);
    await waitFor(() => {
      expect(screen.queryByText('Moved')).toBeNull();
    });
    expect(screen.getByText('Kept')).toBeTruthy();
  });

  it('keeps an entry until the shell has kept its removal', async () => {
    const { shell, answerRemove } = fakeShell({
      holdRemoves: true,
      recents: [
        {
          kind: 'folder',
          title: 'Moved',
          location: '/home/ada/moved',
          problem: { kind: 'gone', reason: 'This folder is no longer there.' },
        },
      ],
    });
    render(<StartPage shell={shell} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Moved from recent Spaces' }));
    expect(screen.getByText('Moved')).toBeTruthy();

    await answerRemove();
    expect(screen.queryByText('Moved')).toBeNull();
  });

  it('keeps an entry whose removal the shell could not keep', async () => {
    const { shell, asked } = fakeShell({
      keepsRemoval: false,
      recents: [
        {
          kind: 'folder',
          title: 'Moved',
          location: '/home/ada/moved',
          problem: { kind: 'gone', reason: 'This folder is no longer there.' },
        },
      ],
    });
    render(<StartPage shell={shell} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Moved from recent Spaces' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(asked.at(-1)?.kind).toBe('remove-recent');
    expect(screen.getByText('Moved')).toBeTruthy();
  });

  it('shows why a recent folder that is gone or holds no Space did not open, with Remove', async () => {
    const { shell } = fakeShell({
      recents: [{ kind: 'folder', title: 'Emptied', location: '/home/ada/emptied' }],
      openRecent: () => ({ of: 'gone', reason: 'This folder holds no Space.' }),
    });
    render(<StartPage shell={shell} />);

    fireEvent.click(await screen.findByRole('button', { name: /Emptied/u }));

    expect(await screen.findByText('This folder holds no Space.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Emptied from recent Spaces' })).toBeTruthy();
  });

  it('keeps why a recent folder found holding no Space while New Space waits for the shell did not open', async () => {
    const { shell, answerView } = fakeShell({
      holdViews: true,
      recents: [{ kind: 'folder', title: 'Emptied', location: '/home/ada/emptied' }],
      openRecent: () => ({ of: 'gone', reason: 'This folder holds no Space.' }),
    });
    render(<StartPage shell={shell} />);
    await answerView();

    fireEvent.click(await screen.findByRole('button', { name: 'New Space' }));
    fireEvent.click(screen.getByRole('button', { name: /Emptied/u }));
    expect(await screen.findByText('This folder holds no Space.')).toBeTruthy();
    await answerView();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(await screen.findByText('This folder holds no Space.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Emptied from recent Spaces' })).toBeTruthy();
  });

  it('keeps an entry removed while New Space waits for the shell out of Recent', async () => {
    const { shell, answerView } = fakeShell({
      holdViews: true,
      recents: [
        {
          kind: 'folder',
          title: 'Moved',
          location: '/home/ada/moved',
          problem: { kind: 'gone', reason: 'This folder is no longer there.' },
        },
        { kind: 'folder', title: 'Kept', location: '/home/ada/kept' },
      ],
    });
    render(<StartPage shell={shell} />);
    await answerView();

    fireEvent.click(await screen.findByRole('button', { name: 'New Space' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Moved from recent Spaces' }));
    await answerView();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(await screen.findByText('Kept')).toBeTruthy();
    expect(screen.queryByText('Moved')).toBeNull();
  });

  it('shows why a recent Space the page could not ask the shell to open did not open, with Try again', async () => {
    const reason = 'The Space did not open: command start_open_recent not allowed';
    const { shell } = fakeShell({
      recents: [{ kind: 'sqlite', title: 'Field notes', location: '/home/ada/notes.db' }],
      openRecent: () => ({ of: 'failed', reason }),
    });
    render(<StartPage shell={shell} />);

    fireEvent.click(await screen.findByRole('button', { name: /Field notes/u }));

    expect(await screen.findByText(reason)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Try again/u })).toBeTruthy();
  });

  it('names Try again and Remove for an entry that did not open by their visible text', async () => {
    render(
      <StartPage
        shell={
          fakeShell({
            recents: [
              {
                kind: 'folder',
                title: 'Design tour',
                location: '/home/ada/tour',
                problem: { kind: 'failed', reason: 'One of its files could not be read.' },
              },
            ],
          }).shell
        }
      />,
    );

    const retry = await screen.findByRole('button', { name: /^Try again/u });
    expect(retry.textContent).toBe('Try again');
    expect(screen.getByText('One of its files could not be read.')).toBeTruthy();
  });

  it('asks the shell for its file chooser from Open SQLite File…', async () => {
    const { shell, asked } = fakeShell();
    render(<StartPage shell={shell} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open SQLite File…' }));

    expect(asked).toEqual([{ kind: 'open-sqlite-file' }]);
  });

  it('asks the shell for its folder chooser from Open Folder…', async () => {
    const { shell, asked } = fakeShell();
    render(<StartPage shell={shell} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open Folder…' }));

    expect(asked).toEqual([{ kind: 'open-folder' }]);
  });
});

describe('New Space', () => {
  async function openForm(shell: StartShell): Promise<void> {
    render(<StartPage shell={shell} />);
    fireEvent.click(await screen.findByRole('button', { name: 'New Space' }));
    await screen.findByRole('form', { name: 'New Space' });
  }

  it('starts with the defaults, the name focused, and names the folder Create Space makes', async () => {
    await openForm(fakeShell().shell);

    expect(nameField()).toHaveProperty('value', 'Untitled Space');
    expect(document.activeElement).toBe(nameField());
    expect(locationField()).toHaveProperty('value', '/home/ada/Documents');
    expect(locationField()).toHaveProperty('readOnly', true);
    expect(screen.getByText('/untitled-space')).toBeTruthy();
  });

  it('names the folder by the name as typed, in lower case with words joined by dashes', async () => {
    await openForm(fakeShell().shell);

    fireEvent.change(nameField(), { target: { value: 'A Space with a long descriptive name' } });

    expect(screen.getByText('/a-space-with-a-long-descriptive-name')).toBeTruthy();
  });

  it('shows one status naming the Space while it is written and opened', async () => {
    const { shell, asked } = fakeShell();
    await openForm(shell);

    fireEvent.click(createButton());

    expect(asked).toEqual([
      { kind: 'create', location: '/home/ada/Documents', name: 'Untitled Space' },
    ]);
    const status = await screen.findByRole('status');
    expect(status.textContent).toContain('Opening Untitled Space…');
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('refuses a name beside the field, keeping the draft, and asks for a name in the folder line', async () => {
    await openForm(
      fakeShell({
        create: () => ({ of: 'name', rule: 'no-letters-or-digits' }),
      }).shell,
    );

    fireEvent.change(nameField(), { target: { value: '?!' } });
    fireEvent.click(createButton());

    const reason = await screen.findByText(
      'A name needs a letter or a number, to name its folder. Add a word.',
    );
    expect(nameField()).toHaveProperty('value', '?!');
    expect(nameField().getAttribute('aria-invalid')).toBe('true');
    expect(nameField().getAttribute('aria-describedby')).toContain(reason.id);
    expect(screen.getByText('Choose a name to see the folder it creates.')).toBeTruthy();

    fireEvent.change(nameField(), { target: { value: 'Q3 review' } });
    expect(screen.queryByText(/^A name needs/u)).toBeNull();
    expect(nameField().getAttribute('aria-invalid')).toBe('false');
  });

  it('refuses a folder that holds something on Name, naming the Location and the name, and asks for a name in the folder line', async () => {
    await openForm(fakeShell({ create: () => ({ of: 'folder' }) }).shell);

    fireEvent.click(createButton());

    const reason = await screen.findByText(
      'Documents already has a folder called “untitled-space” with files in it. Choose another name.',
    );
    expect(nameField().getAttribute('aria-invalid')).toBe('true');
    expect(nameField().getAttribute('aria-describedby')).toContain(reason.id);
    expect(screen.getByText('Choose a name to see the folder it creates.')).toBeTruthy();
    expect(screen.queryByText(/Creates /u)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();
  });

  it('shows a cause another Location fixes on Location, its system words behind a closed Details', async () => {
    const { shell, finishCreate } = fakeShell();
    await openForm(shell);
    fireEvent.change(nameField(), { target: { value: 'Board deck' } });

    fireEvent.click(createButton());
    await screen.findByRole('status');
    act(() =>
      finishCreate({ of: 'no-permission', detail: 'Permission denied (os error 13): /home/ada' }),
    );

    const reason = await screen.findByText(
      'You can’t create folders in Documents. Choose another path.',
    );
    expect(locationField().getAttribute('aria-invalid')).toBe('true');
    expect(locationField().getAttribute('aria-describedby')).toContain(reason.id);
    expect(screen.getByRole('button', { name: 'Browse…' }).getAttribute('aria-describedby')).toBe(
      reason.id,
    );
    expect(nameField().getAttribute('aria-invalid')).toBe('false');
    expect(screen.queryByText(/Creates /u)).toBeNull();
    expect(nameField()).toHaveProperty('value', 'Board deck');
    expect(createButton()).toBeTruthy();

    const details = screen.getByRole('button', { name: 'Details' });
    expect(details.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Permission denied (os error 13): /home/ada')).toBeNull();
    fireEvent.click(details);
    expect(await screen.findByText('Permission denied (os error 13): /home/ada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide details' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('moves focus to Browse… after a cause on Location, so typing cannot replace the name', async () => {
    const { shell, finishCreate } = fakeShell();
    await openForm(shell);
    fireEvent.change(nameField(), { target: { value: 'Board deck' } });

    fireEvent.click(createButton());
    await screen.findByRole('status');
    act(() => finishCreate({ of: 'read-only', detail: 'Read-only file system (os error 30)' }));

    await screen.findByText(/is read-only/u);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Browse…' }));
    expect(nameField()).toHaveProperty('value', 'Board deck');
  });

  it('focuses and selects the name after a refusal on Name, and leaves a draft being edited alone', async () => {
    const { shell, finishCreate } = fakeShell();
    await openForm(shell);
    fireEvent.change(nameField(), { target: { value: 'Q3/Q4' } });

    fireEvent.click(createButton());
    await screen.findByRole('status');
    act(() => finishCreate({ of: 'name', rule: 'reserved' }));

    await screen.findByText(/^Windows keeps/u);
    const field = nameField();
    if (!(field instanceof HTMLInputElement)) throw new Error('Name is not an input');
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Q3/Q4'.length]);

    field.setSelectionRange(5, 5);
    fireEvent.change(field, { target: { value: 'Q3-Q4' } });
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(field.selectionEnd);
  });

  it('makes Browse… the default button after a cause on Location, so Enter chooses a Location rather than creating again', async () => {
    const { shell, asked } = fakeShell({
      create: () => ({ of: 'no-permission', detail: 'Permission denied (os error 13)' }),
    });
    await openForm(shell);
    fireEvent.click(createButton());
    await screen.findByText(/You can’t create folders/u);

    // Enter in a field activates the form's default button: its first submit
    // button in tree order (HTML's implicit submission).
    const form = screen.getByRole('form', { name: 'New Space' });
    const defaultButton = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(defaultButton?.textContent).toBe('Browse…');
    if (defaultButton !== null) fireEvent.click(defaultButton);

    await waitFor(() =>
      expect(asked.at(-1)).toEqual({ kind: 'browse', location: '/home/ada/Documents' }),
    );
    expect(asked.filter((each) => each.kind === 'create')).toHaveLength(1);
  });

  it('words each cause another Location fixes, naming the Location’s last folder', async () => {
    const cases: readonly [NotCreated, string][] = [
      [
        { of: 'read-only', detail: 'Read-only file system (os error 30)' },
        'Documents is read-only. Choose another path.',
      ],
      [
        { of: 'location-gone', detail: 'Not a directory (os error 20)' },
        'Documents can’t be found. It may have been moved, or its disk removed. Choose another path.',
      ],
    ];
    for (const [answer, sentence] of cases) {
      const { unmount } = render(<StartPage shell={fakeShell({ create: () => answer }).shell} />);
      fireEvent.click(await screen.findByRole('button', { name: 'New Space' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Create Space' }));
      const reason = await screen.findByText(sentence);
      expect(locationField().getAttribute('aria-describedby')).toContain(reason.id);
      unmount();
    }
  });

  it('clears a Location cause when a new Location is chosen with Browse…, and a notice when the name changes', async () => {
    const answers: NotCreated[] = [
      { of: 'read-only', detail: 'Read-only file system (os error 30)' },
      { of: 'disk-full', detail: 'No space left on device (os error 28)', kept: false },
    ];
    await openForm(
      fakeShell({
        create: () => answers.shift() ?? null,
        browse: { location: '/srv/decks', name: 'Untitled Space', separator: '/' },
      }).shell,
    );

    fireEvent.click(createButton());
    await screen.findByText(/is read-only/u);
    fireEvent.click(screen.getByRole('button', { name: 'Browse…' }));
    await waitFor(() => expect(locationField()).toHaveProperty('value', '/srv/decks'));
    expect(screen.queryByText(/is read-only/u)).toBeNull();
    expect(locationField().getAttribute('aria-invalid')).toBe('false');

    fireEvent.click(createButton());
    await screen.findByText(/The disk is full/u);
    fireEvent.change(nameField(), { target: { value: 'Smaller deck' } });
    expect(screen.queryByText(/The disk is full/u)).toBeNull();
  });

  it('shows a failure no field fixes as a notice above the buttons, the form kept', async () => {
    const { shell, finishCreate } = fakeShell({
      browse: { location: '/srv/decks', name: 'Untitled Space', separator: '/' },
    });
    await openForm(shell);
    fireEvent.click(screen.getByRole('button', { name: 'Browse…' }));
    await waitFor(() => expect(locationField()).toHaveProperty('value', '/srv/decks'));
    fireEvent.change(nameField(), { target: { value: 'Board deck' } });

    fireEvent.click(createButton());
    await screen.findByRole('status');
    act(() =>
      finishCreate({
        of: 'disk-full',
        detail: 'No space left on device (os error 28)',
        kept: false,
      }),
    );

    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain(
      'The disk is full, so the Space wasn’t created. Free up some space and try again.',
    );
    expect(nameField().getAttribute('aria-invalid')).toBe('false');
    expect(locationField().getAttribute('aria-invalid')).toBe('false');
    expect(within(notice).queryByText('No space left on device (os error 28)')).toBeNull();
    fireEvent.click(within(notice).getByRole('button', { name: 'Details' }));
    expect(await within(notice).findByText('No space left on device (os error 28)')).toBeTruthy();
    expect(nameField()).toHaveProperty('value', 'Board deck');
    expect(locationField()).toHaveProperty('value', '/srv/decks');
    expect(createButton()).toBeTruthy();
  });

  it('says anything else failed in a notice, and that part was left only when it was', async () => {
    await openForm(
      fakeShell({
        create: () => ({ of: 'failed', detail: 'Input/output error (os error 5)', kept: true }),
      }).shell,
    );

    fireEvent.click(createButton());

    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain(
      'The Space couldn’t be finished. Part of it is in the folder “untitled-space”. Choose another name or path.',
    );
    expect(within(notice).getByRole('button', { name: 'Details' })).toBeTruthy();
  });

  it('offers to open the folder of a Space written and not opened', async () => {
    const { shell, asked } = fakeShell({
      create: () => ({
        of: 'not-opened',
        folder: '/home/ada/Documents/untitled-space',
        detail: 'Could not open it',
      }),
    });
    await openForm(shell);

    fireEvent.click(createButton());

    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain('The Space was created but couldn’t be opened.');
    expect(notice.textContent).not.toContain('kept');
    fireEvent.click(within(notice).getByRole('button', { name: 'Open Folder…' }));
    expect(asked.at(-1)).toEqual({
      kind: 'open-recent',
      dataSource: { kind: 'folder', location: '/home/ada/Documents/untitled-space' },
    });
  });

  it('says why on the form when the folder of a Space written and not opened is gone by Open Folder…', async () => {
    const { shell } = fakeShell({
      create: () => ({
        of: 'not-opened',
        folder: '/home/ada/Documents/untitled-space',
        detail: 'Could not open it',
      }),
      openRecent: () => ({ of: 'gone', reason: 'This folder is no longer there.' }),
    });
    await openForm(shell);

    fireEvent.click(createButton());
    fireEvent.click(
      within(await screen.findByRole('alert')).getByRole('button', { name: 'Open Folder…' }),
    );

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'This folder is no longer there. Create the Space again, or choose another name or path.',
      ),
    );
    const notice = screen.getByRole('alert');
    expect(within(notice).queryByRole('button', { name: 'Open Folder…' })).toBeNull();
    expect(nameField()).toHaveProperty('value', 'Untitled Space');
  });

  it('takes the defaults of a Location chosen with Browse…, keeping a name already typed', async () => {
    const { shell, asked } = fakeShell({
      browse: { location: '/srv/decks', name: 'Untitled Space 2', separator: '/' },
    });
    await openForm(shell);

    fireEvent.click(screen.getByRole('button', { name: 'Browse…' }));
    await waitFor(() => expect(nameField()).toHaveProperty('value', 'Untitled Space 2'));
    expect(asked).toEqual([{ kind: 'browse', location: '/home/ada/Documents' }]);

    fireEvent.change(nameField(), { target: { value: 'Mine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Browse…' }));
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(nameField()).toHaveProperty('value', 'Mine');
  });

  it('returns to the start screen on Cancel or Escape', async () => {
    await openForm(fakeShell().shell);

    fireEvent.keyDown(nameField(), { key: 'Escape' });
    expect(await screen.findByRole('button', { name: 'New Space' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'New Space' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'New Space' })).toBeTruthy();
  });

  it('opens on the form File › New Space… asks for, where Cancel closes the window', async () => {
    window.history.replaceState(null, '', '/start.html#new-space');
    const { shell, asked } = fakeShell();
    render(<StartPage shell={shell} />);

    await screen.findByRole('form', { name: 'New Space' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(asked).toEqual([{ kind: 'close' }]);
  });

  it('draws no form from a late answer once Cancel has returned to the start screen', async () => {
    const { shell, answerView } = fakeShell({ holdViews: true });
    render(<StartPage shell={shell} />);
    await answerView();
    const newSpace = await screen.findByRole('button', { name: 'New Space' });

    fireEvent.click(newSpace);
    fireEvent.click(newSpace);
    await answerView('newest');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await answerView();

    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.getByRole('button', { name: 'New Space' })).toBeTruthy();
  });

  it('draws no form from a late answer once Create Space shows the opening status', async () => {
    const { shell, answerView } = fakeShell({ holdViews: true });
    render(<StartPage shell={shell} />);
    await answerView();
    const newSpace = await screen.findByRole('button', { name: 'New Space' });

    fireEvent.click(newSpace);
    fireEvent.click(newSpace);
    await answerView('newest');
    fireEvent.click(await screen.findByRole('button', { name: 'Create Space' }));
    await answerView();

    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Opening Untitled Space…');
  });

  it('shows no failure from a late refusal once Cancel has returned to the start screen', async () => {
    const { shell, answerView, failView } = fakeShell({ holdViews: true });
    render(<StartPage shell={shell} />);
    await answerView();
    const newSpace = await screen.findByRole('button', { name: 'New Space' });

    fireEvent.click(newSpace);
    fireEvent.click(newSpace);
    await answerView('newest');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await failView();

    expect(screen.queryByText('The Start window couldn’t load')).toBeNull();
    expect(screen.getByRole('button', { name: 'New Space' })).toBeTruthy();
  });

  it('shows no failure from a late refusal once Create Space shows the opening status', async () => {
    const { shell, answerView, failView } = fakeShell({ holdViews: true });
    render(<StartPage shell={shell} />);
    await answerView();
    const newSpace = await screen.findByRole('button', { name: 'New Space' });

    fireEvent.click(newSpace);
    fireEvent.click(newSpace);
    await answerView('newest');
    fireEvent.click(await screen.findByRole('button', { name: 'Create Space' }));
    await failView();

    expect(screen.queryByText('The Start window couldn’t load')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Opening Untitled Space…');
  });

  it('moves to the form when the shell asks for it while the start screen shows', async () => {
    render(<StartPage shell={fakeShell().shell} />);
    await screen.findByRole('button', { name: 'New Space' });

    act(() => {
      window.location.hash = 'new-space';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(await screen.findByRole('form', { name: 'New Space' })).toBeTruthy();
  });
});

describe('Connect to a PostgreSQL database', () => {
  const urlField = () => screen.getByRole('textbox', { name: 'URL' });
  const passwordField = () => screen.getByLabelText('Password');
  const connectButton = () => screen.getByRole('button', { name: 'Connect' });

  async function openForm(shell: StartShell): Promise<void> {
    render(<StartPage shell={shell} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect PostgreSQL Database…' }));
    await screen.findByRole('form', { name: 'Connect to a PostgreSQL Database' });
  }

  it('asks for a URL, focused, and a separate password field that hides what is typed', async () => {
    await openForm(fakeShell().shell);

    expect(document.activeElement).toBe(urlField());
    expect(passwordField()).toHaveProperty('type', 'password');
    expect(
      screen.getByText(/Password is session-scoped and not permanently saved/u, { exact: false }),
    ).toBeTruthy();
  });

  it('hands the shell the URL and the password, and shows one status while it connects', async () => {
    const { shell, asked } = fakeShell();
    await openForm(shell);

    fireEvent.change(urlField(), { target: { value: 'postgres://ada@db.example/slides' } });
    fireEvent.change(passwordField(), { target: { value: 'hunter2' } });
    fireEvent.click(connectButton());

    expect(asked).toEqual([
      { kind: 'connect-postgres', url: 'postgres://ada@db.example/slides', password: 'hunter2' },
    ]);
    expect((await screen.findByRole('status')).textContent).toContain(
      'Connecting to the PostgreSQL database…',
    );
    expect(screen.queryByText(/hunter2/u)).toBeNull();
  });

  it('asks the shell once however often Connect is pressed while it connects', async () => {
    const { shell, asked } = fakeShell();
    await openForm(shell);
    fireEvent.change(urlField(), { target: { value: 'postgres://ada@db.example/slides' } });

    fireEvent.click(connectButton());
    fireEvent.click(connectButton());

    expect(asked).toHaveLength(1);
  });

  it('shows why the database did not open above the buttons, the URL and password kept', async () => {
    const { shell, finishConnect } = fakeShell();
    await openForm(shell);
    fireEvent.change(urlField(), { target: { value: 'postgres://ada@db.example/slides' } });
    fireEvent.change(passwordField(), { target: { value: 'hunter2' } });
    fireEvent.click(connectButton());

    await finishConnect(
      'The PostgreSQL database postgres://ada@db.example/slides could not be opened: it has not been migrated.',
    );

    expect((await screen.findByRole('alert')).textContent).toContain(
      'could not be opened: it has not been migrated.',
    );
    expect(urlField()).toHaveProperty('value', 'postgres://ada@db.example/slides');
    expect(passwordField()).toHaveProperty('value', 'hunter2');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('clears a refusal once the URL changes', async () => {
    await openForm(fakeShell({ connect: () => 'Name the PostgreSQL database by its URL.' }).shell);
    fireEvent.click(connectButton());
    await screen.findByRole('alert');

    fireEvent.change(urlField(), { target: { value: 'postgres://ada@db.example/slides' } });

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('returns to the start screen on Cancel or Escape', async () => {
    await openForm(fakeShell().shell);

    fireEvent.keyDown(urlField(), { key: 'Escape' });
    fireEvent.click(await screen.findByRole('button', { name: 'Connect PostgreSQL Database…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(await screen.findByRole('button', { name: 'New Space' })).toBeTruthy();
  });

  it('opens on the form File › Connect PostgreSQL Database… asks for, where Cancel closes the window', async () => {
    window.history.replaceState(null, '', '/start.html#postgres');
    const { shell, asked } = fakeShell();
    render(<StartPage shell={shell} />);

    await screen.findByRole('form', { name: 'Connect to a PostgreSQL Database' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(asked).toEqual([{ kind: 'close' }]);
  });

  it('moves to the form when the shell asks for it while the start screen shows', async () => {
    render(<StartPage shell={fakeShell().shell} />);
    await screen.findByRole('button', { name: 'New Space' });

    act(() => {
      window.location.hash = 'postgres';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(
      await screen.findByRole('form', { name: 'Connect to a PostgreSQL Database' }),
    ).toBeTruthy();
  });
});
