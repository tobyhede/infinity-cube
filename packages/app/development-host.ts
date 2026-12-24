import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withDeadline, type SpawnHook } from '@project/host-process';
import { createServer, type InlineConfig, type ViteDevServer } from 'vite';
import { z } from 'zod';
import { rustHostViteConfig } from './database-vite-config';
import { runWithCleanup } from './run-with-cleanup';
import {
  startDatabaseHost,
  startDirectoryHost,
  type AggregateSource,
  type DatabaseStore,
  type RustHost,
  type RustHostOptions,
} from './rust-host';

/**
 * The hosts behind each `pnpm dev*` script (Storage ST-133): Vite, serving the
 * browser application from source with hot reload, in front of an
 * `infinity-cube` process of its own that answers every server request. No
 * TypeScript server code loads.
 */

const appRoot = fileURLToPath(new URL('.', import.meta.url));
const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));

/** The prefix of every temporary directory a development host makes. */
export const DEVELOPMENT_DIRECTORY_PREFIX = 'infinity-cube-dev-';

/** What the Rust host behind a development host serves. */
export type DevelopmentStore =
  | AggregateSource
  | { readonly kind: 'database'; readonly store: DatabaseStore; readonly migrate: boolean };

export interface DevelopmentHostOptions {
  /** The Vite host's port, taken strictly: a taken one fails the start. */
  readonly port: number;
  /** The Rust CLI as a program and its leading arguments: the built binary by default. */
  readonly cli?: readonly string[] | undefined;
  /** Variables set over this process's own for the Rust CLI. */
  readonly env?: Readonly<Record<string, string>> | undefined;
  /** Handed what the Rust CLI writes to standard error, as it is written. */
  readonly onStderr?: ((text: string) => void) | undefined;
  /** How long Vite has to close before the stop goes on without it: {@link VITE_CLOSE_DEADLINE_MS} by default. */
  readonly viteCloseDeadlineMs?: number | undefined;
  /** Handed a way to kill each Rust process as soon as it is spawned. */
  readonly onSpawn?: SpawnHook | undefined;
  /**
   * Vite's own settings, for a test: its optimizer cache is otherwise the one
   * every development script shares, which a test must not write.
   */
  readonly vite?: Pick<InlineConfig, 'cacheDir' | 'logLevel'> | undefined;
}

export interface DevelopmentHost {
  readonly server: ViteDevServer;
  /** Resolves with the Rust process's exit code once it is gone, asked to stop or not. */
  readonly rustExited: Promise<number | null>;
  /**
   * Close Vite, stop the Rust process and remove any temporary directory it
   * ran, whether or not Vite closes in time. Fails when it does not.
   */
  readonly stop: () => Promise<void>;
}

/**
 * How long Vite has to close. Its close waits for every request, transform and
 * plugin hook in flight and has no limit of its own, so one that never settles
 * would otherwise keep the Rust process from ever being stopped.
 */
const VITE_CLOSE_DEADLINE_MS = 5_000;

const spaceIdentitySchema = z.object({ id: z.string().uuid() });

/**
 * Turn `directory`, holding a single Space as `pnpm roadmap:space` writes one
 * (`space.json`, `resources/` and `assets/`), into an Aggregate directory of
 * that Space alone, which is what `infinity-cube run` takes: the Space's files
 * move under its id, and the assets stay at the Aggregate's root.
 */
export const layOutAsAggregate = async (directory: string): Promise<void> => {
  const { id } = spaceIdentitySchema.parse(
    JSON.parse(await readFile(path.join(directory, 'space.json'), 'utf8')),
  );
  await mkdir(path.join(directory, id));
  for (const name of ['space.json', 'resources']) {
    await rename(path.join(directory, name), path.join(directory, id, name));
  }
  await writeFile(
    path.join(directory, 'aggregate.json'),
    `${JSON.stringify({ version: 1, metaSpaceId: id }, null, 2)}\n`,
  );
};

const developmentViteConfig = (
  rustPort: number,
  { port, vite }: DevelopmentHostOptions,
): InlineConfig => ({
  ...vite,
  ...rustHostViteConfig(rustPort),
  configFile: false,
  root: appRoot,
  server: { port, strictPort: true },
});

const startRustHost = (
  store: DevelopmentStore,
  { cli, env, onStderr, onSpawn }: DevelopmentHostOptions,
): Promise<RustHost> => {
  const options: RustHostOptions = {
    cli,
    onSpawn,
    // The root, so a `serve` finds the root's `.env` wherever the script was started.
    process: { cwd: repositoryRoot, env, detached: true, onStderr },
  };
  return store.kind === 'database'
    ? startDatabaseHost(store.store, { ...options, migrate: store.migrate })
    : startDirectoryHost(store, { ...options, directoryPrefix: DEVELOPMENT_DIRECTORY_PREFIX });
};

/**
 * Start a script's two hosts. A start that fails leaves no process or
 * temporary directory behind.
 */
export const startDevelopmentHost = async (
  store: DevelopmentStore,
  options: DevelopmentHostOptions,
): Promise<DevelopmentHost> => {
  const rust = await startRustHost(store, options);
  let server: ViteDevServer | undefined;
  const closeVite = async (): Promise<void> => {
    if (server === undefined) return;
    const deadlineMs = options.viteCloseDeadlineMs ?? VITE_CLOSE_DEADLINE_MS;
    await withDeadline(
      server.close(),
      deadlineMs,
      () => new Error(`Vite did not close within ${String(deadlineMs)}ms`),
    );
  };
  try {
    server = await createServer(developmentViteConfig(rust.port, options));
    await server.listen();
  } catch (error) {
    // Whatever the clean-up meets, why the start failed is what is reported.
    await closeVite().catch(() => undefined);
    await rust.stop().catch(() => undefined);
    throw error;
  }
  return {
    server,
    rustExited: rust.exited,
    stop: () => runWithCleanup(closeVite, [rust.stop]),
  };
};
