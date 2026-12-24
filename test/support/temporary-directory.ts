import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Run `body` with a fresh directory under the system's temporary directory,
 * named from `prefix`, and remove it however `body` ends.
 */
export const inTemporaryDirectory = async <T>(
  prefix: string,
  body: (directory: string) => Promise<T>,
): Promise<T> => {
  const directory = await mkdtemp(join(tmpdir(), prefix));
  try {
    return await body(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};
