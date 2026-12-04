import { spaceFolderName } from '#src/space-folder-name';
import {
  locationOf,
  type NewSpaceDefaults,
  type NotCreated,
  type RecentSpace,
  type StartShell,
} from '#src/start-shell';

/**
 * Answers in the desktop shell's place for the Start window's stories,
 * through the same `StartShell` interface the shell's own invoke commands
 * implement. What it refuses stands in for `new_space_folder`'s rules
 * (`packages/desktop/src-tauri/src/new_space_folder.rs`), whose own tests
 * hold them; a name with no letter or digit is refused as the shell refuses it,
 * the name `Disk full` fails its write after both fields were accepted, and
 * every other Create Space is left opening, as the shell leaves it once it
 * closes the window. A PostgreSQL URL naming the database `unmigrated` is
 * refused as the shell refuses a database it cannot read, and every other
 * Connect is left connecting.
 */
export function storyStartShell(recents: readonly RecentSpace[]): StartShell {
  const documents: NewSpaceDefaults = {
    location: '/Users/ada/Documents',
    name: recents.some(
      (recent) => locationOf(recent.dataSource) === '/Users/ada/Documents/untitled-space',
    )
      ? 'Untitled Space 2'
      : 'Untitled Space',
    separator: '/',
  };
  return {
    view: () => Promise.resolve({ recents, newSpace: documents }),
    browse: () => Promise.resolve({ ...documents, location: '/Users/ada/Desktop' }),
    createSpace: (location, name): Promise<NotCreated | null> => {
      if (spaceFolderName(name) === '') {
        return Promise.resolve({ of: 'name', rule: 'no-letters-or-digits' });
      }
      if (name === 'Disk full') {
        return Promise.resolve({
          of: 'disk-full',
          detail: `${location}/${name}: No space left on device (os error 28)`,
          kept: false,
        });
      }
      return new Promise(() => undefined);
    },
    openFolder: () => undefined,
    openRecent: () => Promise.resolve(null),
    removeRecent: () => Promise.resolve(true),
    openSqliteFile: () => undefined,
    connectPostgres: (url): Promise<string | null> => {
      if (url.endsWith('/unmigrated')) {
        return Promise.resolve(
          `The PostgreSQL database ${url} could not be opened: relation "spaces" does not exist. InfinityCube migrates nothing: if it has not been migrated, run infinity-cube migrate --store postgres, with DATABASE_URL naming the database, then open it again.`,
        );
      }
      return new Promise(() => undefined);
    },
    close: () => undefined,
  };
}
