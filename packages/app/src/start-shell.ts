import type { JsonValue } from '@project/core';
import { z } from 'zod';

/**
 * What the Start window's page asks of the desktop shell (Storage ST-131),
 * and the shell's own implementation over the invoke commands its window
 * alone may call (`packages/desktop/src-tauri/src/start.rs`,
 * `capabilities/start.json`). The page is drawn against this interface, so a
 * test or a story answers in the shell's place.
 */

const newSpaceDefaultsSchema = z.object({
  /** The folder the new Space's folder goes in. */
  location: z.string(),
  /** `Untitled Space`, or the first free name after it, in `location`. */
  name: z.string(),
  /** The platform's path separator, for naming `<location>/<folder name>`. */
  separator: z.string(),
});

/**
 * A folder, a SQLite file or a PostgreSQL database (ADR 0181), named by its
 * own term and holding where it is: a path, or a PostgreSQL URL with no
 * password. The shell spells it so (`DataSource::to_value` in `recent.rs`),
 * and the page hands it back unchanged.
 */
const recentDataSourceSchema = z.union([
  z.object({ folder: z.string() }).strict(),
  z.object({ sqliteFile: z.string() }).strict(),
  z.object({ postgresDatabase: z.string() }).strict(),
]);

const recentSpaceSchema = z.object({
  dataSource: recentDataSourceSchema,
  title: z.string(),
  /** Open in a window: choosing it shows that window. */
  open: z.boolean().optional(),
  /**
   * Why it did not open at launch, or that its folder is gone. A Space skipped
   * at launch that Recent does not hold is listed after Recent with why.
   */
  problem: z.object({ kind: z.enum(['gone', 'failed']), reason: z.string() }).optional(),
});

/**
 * What opening a recent Space answers: nothing; that a PostgreSQL database
 * wants a password the shell did not find, by its URL with no password, so
 * the page asks for one; or that a folder is gone or holds no Space, saying
 * which, so the page shows why beside the entry with Remove (ADR 0189).
 */
const recentOpenedSchema = z
  .union([
    z.object({ of: z.literal('needs-password'), url: z.string() }),
    z.object({ of: z.literal('gone'), reason: z.string() }),
  ])
  .nullable();

const startWindowViewSchema = z.object({
  recents: z.array(recentSpaceSchema).readonly(),
  newSpace: newSpaceDefaultsSchema,
});

/**
 * Why Create Space wrote nothing, or opened nothing, by stable code
 * (`NotCreated::to_page` in `start.rs`). The page words each code
 * (`start-refusal.ts`); `detail` is the system's own words, shown only behind
 * Details.
 */
const notCreatedSchema = z.union([
  /** The name breaks one of New Space's rules: shown on Name. */
  z.object({
    of: z.literal('name'),
    rule: z.enum(['no-letters-or-digits', 'reserved', 'taken-by-a-file']),
  }),
  /** `<location>/<folder name>` holds something: shown on Name. */
  z.object({ of: z.literal('folder') }),
  /** Fixed by choosing another Location: shown on Location. */
  z.object({
    of: z.enum(['no-permission', 'read-only', 'location-gone']),
    detail: z.string(),
  }),
  /** No field fixes it: a notice, saying whether anything was left in the folder. */
  z.object({ of: z.enum(['disk-full', 'failed']), detail: z.string(), kept: z.boolean() }),
  /** Written to `folder` and not opened: a notice offering to open it. */
  z.object({ of: z.literal('not-opened'), folder: z.string(), detail: z.string() }),
]);

export type NewSpaceDefaults = z.infer<typeof newSpaceDefaultsSchema>;
export type RecentSpace = z.infer<typeof recentSpaceSchema>;
/** What names a recent Space to the shell: its Data source. */
export type RecentDataSource = z.infer<typeof recentDataSourceSchema>;

/** Where a recent Space is, whichever its Data source: a path, or a URL. */
export const locationOf = (dataSource: RecentDataSource): string =>
  'folder' in dataSource
    ? dataSource.folder
    : 'sqliteFile' in dataSource
      ? dataSource.sqliteFile
      : dataSource.postgresDatabase;
/**
 * What the page holds of opening a recent Space: the shell's answer, or that
 * the page could not ask it or read its answer, saying why, which the shell
 * never answers itself.
 */
export type RecentOpened =
  z.infer<typeof recentOpenedSchema> | { readonly of: 'failed'; readonly reason: string };
export type StartWindowView = z.infer<typeof startWindowViewSchema>;
export type NotCreated = z.infer<typeof notCreatedSchema>;

export interface StartShell {
  /** The recent Spaces and the New Space form's defaults. */
  view(): Promise<StartWindowView>;
  /** The platform's folder chooser for Location; `null` when cancelled. */
  browse(location: string): Promise<NewSpaceDefaults | null>;
  /**
   * Write `<location>/<folder name>` and open it, answering `null` once its window
   * has opened (the shell then closes this one), or why not.
   */
  createSpace(location: string, name: string): Promise<NotCreated | null>;
  /** Open Folder…: the platform's folder chooser, as File › Open… asks. */
  openFolder(): void;
  /**
   * Open a recent Space, or the folder of a new Space that did not open,
   * answering `{ of: 'needs-password' }` for a database whose password the
   * shell did not find, `{ of: 'gone' }` for a folder that is gone or holds
   * no Space, `{ of: 'failed' }` when the shell refused the invoke or its
   * answer could not be read, or nothing.
   */
  openRecent(dataSource: RecentDataSource): Promise<RecentOpened>;
  /**
   * Remove a recent Space from Recent, answering whether the shell kept the
   * removal, which takes effect only then (ADR 0189).
   */
  removeRecent(dataSource: RecentDataSource): Promise<boolean>;
  /** Open SQLite File…: the platform's file chooser (ADR 0181). */
  openSqliteFile(): void;
  /**
   * Open the PostgreSQL database `url` names, connected with `password` when
   * it is not empty, answering `null` once its window has opened (the shell
   * then closes this one), or why not, naming the database without its
   * password (ADR 0181).
   */
  connectPostgres(url: string, password: string): Promise<string | null>;
  /** Close the Start window. */
  close(): void;
}

/**
 * What the page reads of the global Tauri sets (`app.withGlobalTauri`): a
 * command's answer is the JSON its Rust return value serializes to, and an
 * invoke the shell refuses (a permission this window lacks) rejects.
 */
export interface TauriInvoke {
  invoke(command: string, args?: Record<string, JsonValue>): Promise<JsonValue>;
}

/** The shell's answers to the Start window, through `invoke`. */
export function tauriStartShell(tauri: TauriInvoke): StartShell {
  const invokeIgnoringRefusal = (command: string, args?: Record<string, JsonValue>): void => {
    // These commands answer nothing the page draws, and the page has nowhere
    // to show an invoke the shell refused, so a refusal is dropped.
    tauri.invoke(command, args).catch(() => undefined);
  };
  return {
    view: async () => startWindowViewSchema.parse(await tauri.invoke('start_window_view')),
    browse: async (location) =>
      newSpaceDefaultsSchema.nullable().parse(await tauri.invoke('start_browse', { location })),
    createSpace: async (location, name) => {
      try {
        return notCreatedSchema
          .nullable()
          .parse(await tauri.invoke('start_create_space', { location, name }));
      } catch (error) {
        // An invoke the shell refused, or an answer the schema does not
        // read: either way nothing the page can place on a field.
        return {
          of: 'failed',
          detail: error instanceof Error ? error.message : String(error),
          kept: false,
        };
      }
    },
    openFolder: () => invokeIgnoringRefusal('start_open_folder'),
    openRecent: async (dataSource) => {
      try {
        return recentOpenedSchema.parse(await tauri.invoke('start_open_recent', { dataSource }));
      } catch (error) {
        // An invoke the shell refused, or an answer the schema does not
        // read: either way the Space did not open, and the page says why
        // beside its entry (ADR 0171).
        const detail = error instanceof Error ? error.message : String(error);
        return { of: 'failed', reason: `The Space did not open: ${detail}` };
      }
    },
    removeRecent: async (dataSource) => {
      try {
        return z.boolean().parse(await tauri.invoke('start_remove_recent', { dataSource }));
      } catch {
        // An invoke the shell refused, or an answer the schema does not
        // read: either way nothing was removed.
        return false;
      }
    },
    openSqliteFile: () => invokeIgnoringRefusal('start_open_sqlite_file'),
    connectPostgres: async (url, password) => {
      try {
        return z
          .string()
          .nullable()
          .parse(await tauri.invoke('start_connect_postgres', { url, password }));
      } catch (error) {
        // An invoke the shell refused, or an answer the schema does not
        // read: either way the page shows it as why nothing opened.
        return error instanceof Error ? error.message : String(error);
      }
    },
    close: () => invokeIgnoringRefusal('start_close'),
  };
}
