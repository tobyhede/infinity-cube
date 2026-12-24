import { fileURLToPath } from 'node:url';
import {
  DIRECTORY_PLACEHOLDER,
  startHost,
  STORE_BACKED_LAUNCH,
  type HostCommand,
  type HostStartOptions,
  hostCommandSchema,
} from '../../conformance/http/host-process';
import { RUST_CLI } from '../../packages/app/e2e/rust-host';

/**
 * Which host a restart proof starts, twice in sequence: the SQLite proof
 * (`test/e2e/sqlite-persistence.spec.ts`) against the file `SQLITE_PATH`
 * names, and the PostgreSQL proof (`test/e2e/postgres-persistence.spec.ts`)
 * against the database `DATABASE_URL` names. The Rust CLI's `serve` over the
 * proof's store by default, or a host process another command starts, so the
 * same proof runs against another build of the host unchanged.
 */

/**
 * The environment variable naming another host command, as JSON:
 * `{ "name", "argv", "cwd"?, "env"? }`. `argv` is the program and its
 * arguments, in which `{port}` is replaced with a free loopback port; `env`
 * sets variables over the proof's own environment, which the host otherwise
 * inherits (`SQLITE_PATH` or `DATABASE_URL` among them). The host announces itself on standard
 * output as the HTTP conformance suite's hosts do
 * (`conformance/http/README.md`), and stops on SIGINT, exiting zero.
 */
export const RESTART_PROOF_HOST_VARIABLE = 'INFINITY_CUBE_RESTART_PROOF_HOST';

/**
 * The browser application `pnpm --filter @project/app exec vite build` writes,
 * which a restart proof's Rust host serves through `--built`: that host has no
 * Vite in front of it, and the binary embeds no application unless built to.
 */
export const BUILT_APPLICATION = fileURLToPath(new URL('../../packages/app/dist', import.meta.url));

/** The store a restart proof's host serves. */
export type RestartProofStore = 'sqlite' | 'postgres';

// The conformance suite's command schema, less the placeholders this proof has
// no value for.
const commandSchema = hostCommandSchema.refine(
  (command) => !command.argv.some((argument) => DIRECTORY_PLACEHOLDER.test(argument)),
  {
    message: 'A restart proof host command takes only {port}: it runs no directory or build',
    path: ['argv'],
  },
);

/**
 * The host the environment names, or, when it names none, the Rust CLI
 * serving `store` and the built application (`BUILT_APPLICATION`).
 */
export const restartProofHostFromEnvironment = (
  variable: string | undefined,
  store: RestartProofStore,
): HostCommand => {
  if (variable === undefined || variable === '') {
    return {
      name: 'Rust CLI',
      argv: [RUST_CLI, 'serve', '--store', store, '--port', '{port}', '--built', BUILT_APPLICATION],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(variable);
  } catch {
    throw new Error(`${RESTART_PROOF_HOST_VARIABLE} is not valid JSON: ${variable}`);
  }
  return commandSchema.parse(parsed);
};

/** A host the proof started, reachable at `baseURL`. */
export interface StartedRestartProofHost {
  readonly baseURL: string;
  /**
   * Stop the host and answer once its process is gone, so nothing holds the
   * store when the proof opens it next. Fails when the host exits
   * non-zero, or has to be killed.
   */
  readonly stop: () => Promise<void>;
}

/** How long a host is given to exit on SIGINT before it is killed: well inside the proof's 120s timeout (`playwright.sqlite.config.ts`). */
const STOP_DEADLINE_MS = 15_000;

/**
 * Start the host `command` names, through the HTTP conformance suite's driver
 * (`conformance/http/host-process.ts`): spawned with `{port}` filled, found
 * through the line it announces, stopped by SIGINT. `onSpawn` is handed a way
 * to kill the host as soon as it is spawned, so a proof abandoned while the
 * host starts can still kill it.
 */
export const startCommandHost = async (
  command: HostCommand,
  options: Pick<HostStartOptions, 'onSpawn'> & { readonly stopDeadlineMs?: number } = {},
): Promise<StartedRestartProofHost> => {
  const started = await startHost(command, STORE_BACKED_LAUNCH, options);
  if (started.kind === 'refused') {
    throw new Error(
      `${command.name} refused to start: ${started.message ?? '(no announcement)'} (exit ${String(started.exitCode)})\n${started.stderr}`,
    );
  }
  const { host } = started;
  const stopDeadlineMs = options.stopDeadlineMs ?? STOP_DEADLINE_MS;
  const stop = (): Promise<void> => host.stop(stopDeadlineMs);
  return { baseURL: host.origin, stop };
};
