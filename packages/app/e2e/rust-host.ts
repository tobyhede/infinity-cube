import {
  startDirectoryHost,
  type AggregateSource,
  type DirectoryHostOptions,
  type RustHost,
} from '../rust-host';

/**
 * The binary every browser suite starts and never builds: CI builds it before
 * the jobs that run them, and a contributor builds it once before `pnpm e2e`,
 * `pnpm e2e:postgres` or `pnpm e2e:sqlite`.
 */
export { RUST_CLI, TRACKED_FIXTURE } from '../rust-host';

/**
 * The prefix of every directory a host makes, so a run can check that none is
 * left behind.
 */
export const E2E_DIRECTORY_PREFIX = 'infinity-cube-e2e-';

/** What a browser test's host runs. */
export type E2eAggregate = AggregateSource;

export type E2eRustHostOptions = Pick<DirectoryHostOptions, 'cli' | 'onSpawn' | 'initDeadlineMs'>;

/** One browser test's Rust host, listening on loopback. */
export type E2eRustHost = RustHost;

/**
 * Start one test's `infinity-cube run <dir> --port <port> --no-open` over a
 * fresh temporary directory holding `aggregate`. A start that fails leaves no
 * process or directory behind.
 */
export const startE2eRustHost = (
  aggregate: E2eAggregate,
  options: E2eRustHostOptions = {},
): Promise<E2eRustHost> =>
  startDirectoryHost(aggregate, { ...options, directoryPrefix: E2E_DIRECTORY_PREFIX });
