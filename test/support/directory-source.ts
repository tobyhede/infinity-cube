import type { Dirent } from 'node:fs';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  readAggregateFrom,
  type AggregateDirectoryContents,
  type AggregateSource,
} from '@project/aggregate';
import type { UUID } from '@project/core';

/*
 * An Aggregate directory on disk, as a source for the TypeScript reader. The
 * product reads a directory only with the Rust host (ADR 0202); Mounting reads
 * a GitHub one through the same reader (ADR 0133). Tests read fixtures and the
 * intake corpus, and run the reader over a real directory, through this.
 */

/** How many files are read at once, well under a process's descriptor limit. */
const READ_CONCURRENCY = 32;

const isMissingFile = (cause: unknown): boolean =>
  cause instanceof Error && 'code' in cause && cause.code === 'ENOENT';

/**
 * Whether anything is at `path` itself, a link included: a link whose target
 * is missing is an entry that cannot be listed, not a directory that is absent.
 */
const isEntry = async (path: string): Promise<boolean> => {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    // Anything but its absence leaves an entry there that could not be listed.
    return !isMissingFile(error);
  }
};

/**
 * An Aggregate directory on disk as a source. A file is a regular file and a
 * child directory a directory; a symbolic link is listed as a link, whatever
 * it names, and the reader refuses one at a path InfinityCube owns. A directory
 * that does not exist lists empty, but one that cannot be listed answers why,
 * as does a file that cannot be read.
 */
export const directorySource = (directory: string): AggregateSource => ({
  name: directory,
  concurrency: READ_CONCURRENCY,
  list: async (inside) => {
    const path = join(directory, inside);
    try {
      const entries = await readdir(path, { withFileTypes: true });
      const named = (kind: (entry: Dirent) => boolean): string[] =>
        entries.filter(kind).map(({ name }) => name);
      return {
        ok: true,
        listing: {
          files: named((entry) => entry.isFile()),
          directories: named((entry) => entry.isDirectory()),
          links: named((entry) => entry.isSymbolicLink()),
        },
      };
    } catch (error) {
      if (isMissingFile(error) && !(await isEntry(path))) {
        return { ok: true, listing: { files: [], directories: [], links: [] } };
      }
      return { ok: false, reason: String(error) };
    }
  },
  read: async (path) => {
    try {
      return { ok: true, bytes: new Uint8Array(await readFile(join(directory, path))) };
    } catch (error) {
      return { ok: false, reason: String(error) };
    }
  },
});

/** Read the Aggregate directory at `directory`, minting each id it leaves out with `newId`. */
export const readAggregate = (
  directory: string,
  newId: () => UUID,
): Promise<AggregateDirectoryContents> => readAggregateFrom(directorySource(directory), newId);
