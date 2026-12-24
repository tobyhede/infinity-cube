import { request as httpRequest, type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import {
  freePort,
  listeningMessageSchema,
  refusedMessageSchema,
  startHostProcess,
  startupMessageReader,
  type HostProcess,
  type HostProcessStart,
  type SpawnHook,
} from '@project/host-process';
import { z } from 'zod';
import type { ConformanceHost, Exchange } from './host';

/**
 * A host run as its own process, driven the way a supervisor and a terminal
 * drive one: started on a directory, found through the one line it
 * announces, reached over loopback HTTP, and stopped by closing its standard
 * input or by SIGINT. `README.md` beside this file states the contract a host
 * command must keep, in words that do not depend on the language it is written
 * in. Spawning, reading the line and the deadlines are `@project/host-process`,
 * which the browser suites' Rust hosts share (`test/unit/e2e-rust-host.test.ts`
 * drives them).
 */

/** What a host says once it can be reached, or why it cannot. */
export type HostAnnouncement =
  | {
      readonly kind: 'listening';
      readonly port: number;
      /**
       * Present for a host that keeps the launch lock: the secret presented once
       * at `/?launch=<secret>` and traded for a session cookie. Absent for a host
       * with no lock, which still refuses another `Host`.
       */
      readonly secret?: string;
    }
  | { readonly kind: 'refused'; readonly message: string };

/**
 * The announcement every host writes: the startup message of
 * `@project/host-process`, extended with the launch secret the desktop sidecar
 * writes (`src/desktop/announcement.ts`), which is optional here.
 * `test/unit/http-conformance-host-process.test.ts` reads every sidecar
 * announcement through it.
 */
const readAnnouncementLine = startupMessageReader(
  z.discriminatedUnion('kind', [
    listeningMessageSchema.extend({ secret: z.string().min(1).optional() }),
    refusedMessageSchema,
  ]),
);

/** Reads a stdout line as the JSON announcement, or `undefined` for any other line. */
export const readJsonAnnouncement = (line: string): HostAnnouncement | undefined => {
  const announcement = readAnnouncementLine(line);
  if (announcement?.kind !== 'listening') return announcement;
  const { port, secret } = announcement;
  return secret === undefined ? { kind: 'listening', port } : { kind: 'listening', port, secret };
};

/**
 * How to start a host. `argv` is the program and its arguments, in which the
 * suite replaces three placeholders: `{directory}` with the Aggregate directory
 * to run, `{port}` with a free loopback port the suite chose, and `{built}` with
 * the stand-in build (`fixture.ts`). A host that takes no `{built}` carries its
 * own build, and the suite checks only the shell's transport.
 */
export interface HostCommand {
  /** A name for the host in test titles. */
  readonly name: string;
  readonly argv: readonly string[];
  readonly cwd?: string;
  /**
   * Variables set in the host's environment, over the suite's own, which the
   * host otherwise inherits.
   */
  readonly env?: Readonly<Record<string, string>>;
  /** Whether closing standard input stops the host as SIGINT does (the desktop sidecar's protocol). */
  readonly stopsOnStdinClose: boolean;
  /**
   * Whether the host keeps the launch lock, and so must announce a secret. The
   * lock cases fail a host that declares this and announces none, and skip one
   * that declares it not.
   */
  readonly keepsLock: boolean;
}

/**
 * A host command as JSON names it. An unknown key fails rather than being
 * dropped. The SQLite restart proof reads its own host command through this
 * schema too, less the keys it does not read (`test/support/restart-proof-host.ts`).
 */
export const hostCommandSchema = z.strictObject({
  name: z.string().min(1),
  argv: z.array(z.string()).min(1),
  cwd: z.string().optional(),
  env: z.record(z.string(), z.string()).optional(),
  stopsOnStdinClose: z.boolean(),
  keepsLock: z.boolean().default(false),
});

type MutableHostCommand = { -readonly [K in keyof HostCommand]: HostCommand[K] };

/**
 * The `HostCommand` a parsed command describes, with `cwd` and `env` present
 * only when it names them.
 */
export const hostCommandOf = (parsed: {
  readonly name: string;
  readonly argv: readonly string[];
  readonly cwd?: string | undefined;
  readonly env?: Readonly<Record<string, string>> | undefined;
  readonly stopsOnStdinClose: boolean;
  readonly keepsLock: boolean;
}): HostCommand => {
  const command: MutableHostCommand = {
    name: parsed.name,
    argv: parsed.argv,
    stopsOnStdinClose: parsed.stopsOnStdinClose,
    keepsLock: parsed.keepsLock,
  };
  if (parsed.cwd !== undefined) command.cwd = parsed.cwd;
  if (parsed.env !== undefined) command.env = parsed.env;
  return command;
};

/** Whether the command is handed the stand-in build, rather than carrying its own. */
export const takesStandInBuild = (command: HostCommand): boolean =>
  command.argv.some((argument) => argument.includes('{built}'));

/** A request as it goes onto the wire, with every header the suite chose. */
export interface WireRequest {
  readonly method: string;
  /** The request target: a pathname and query, sent as written. */
  readonly target: string;
  /**
   * Sent as written. A body is sent with its exact `Content-Length`, unless
   * these name a `Transfer-Encoding`: it is then sent chunked, declaring no
   * length.
   */
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: Uint8Array;
}

/** How long a host that announced a refusal has to exit before the suite kills it. */
const REFUSED_EXIT_DEADLINE_MS = 10_000;

const NO_BODY_STATUSES = new Set([101, 204, 205, 304]);

const responseOf = async (message: IncomingMessage, method: string): Promise<Response> => {
  const chunks: Buffer[] = [];
  for await (const chunk of message) {
    if (chunk instanceof Buffer) chunks.push(chunk);
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers)) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) headers.append(name, one);
  }
  const status = message.statusCode ?? 0;
  const body = method === 'HEAD' || NO_BODY_STATUSES.has(status) ? null : Buffer.concat(chunks);
  return new Response(body, { status, headers });
};

/**
 * Send one request to `127.0.0.1:<port>` exactly as written, `Host` included.
 * `node:http` rather than `fetch`, because `fetch` will not send a `Host`
 * other than the URL's, and the lock cases must.
 */
export const sendOnWire = (port: number, wire: WireRequest): Promise<Response> =>
  new Promise((resolve, reject) => {
    const headers: OutgoingHttpHeaders = { ...wire.headers };
    const chunked = Object.keys(wire.headers).some(
      (name) => name.toLowerCase() === 'transfer-encoding',
    );
    if (wire.body !== undefined && !chunked) {
      headers['content-length'] = String(wire.body.byteLength);
    }
    const outgoing = httpRequest(
      {
        host: '127.0.0.1',
        port,
        method: wire.method,
        path: wire.target,
        headers,
        agent: false,
        setHost: false,
      },
      (message) => {
        responseOf(message, wire.method).then(resolve, reject);
      },
    );
    outgoing.once('error', reject);
    outgoing.end(wire.body === undefined ? undefined : Buffer.from(wire.body));
  });

const headersOf = (request: Request) => Object.fromEntries(request.headers);

/** The `name=value` of the first `Set-Cookie` a response carries. */
const sessionCookieOf = (response: Response): string | undefined =>
  response.headers.getSetCookie()[0]?.split(';')[0];

/** A host process the suite started, listening. */
export interface RunningHost extends ConformanceHost, HostProcess {
  readonly port: number;
  /** The launch secret, for a host that keeps the lock. */
  readonly secret: string | undefined;
  /** The `name=value` session cookie the launch secret was traded for, for a host that keeps the lock. */
  readonly sessionCookie: string | undefined;
  /** The `Host` every request names: `127.0.0.1:<port>`. */
  readonly hostHeader: string;
  /** Sends a request exactly as written, with no `Host` or cookie added. */
  readonly sendRaw: (wire: WireRequest) => Promise<Response>;
}

export type HostStart =
  | { readonly kind: 'listening'; readonly host: RunningHost }
  | Extract<HostProcessStart<HostAnnouncement>, { readonly kind: 'refused' }>;

const substitute = (argument: string, values: Readonly<Record<string, string>>): string =>
  argument.replaceAll(
    /\{(directory|port|built)\}/g,
    (whole, name: string) => values[name] ?? whole,
  );

/** Where the host is started, and what fills the command's placeholders. */
export interface HostLaunch {
  readonly directory: string;
  readonly built: string;
}

/**
 * The launch of a host that runs no directory or build, such as a host over a
 * store (the SQLite restart proof's, `test/support/restart-proof-host.ts`): its
 * command names `{port}` alone, and one naming `{directory}` or `{built}` fails
 * the start before anything is spawned.
 */
export const STORE_BACKED_LAUNCH = { kind: 'store-backed' } as const;
export type StoreBackedLaunch = typeof STORE_BACKED_LAUNCH;

/** A placeholder a store-backed launch has no value for. */
export const DIRECTORY_PLACEHOLDER = /\{(directory|built)\}/;

export interface HostStartOptions {
  /**
   * How long the host has to announce itself, and then to answer its own
   * launch secret, before the suite kills it.
   */
  readonly announceDeadlineMs?: number;
  /**
   * Called with a way to kill the host as soon as it is spawned, before it has
   * announced, so a case that is abandoned while the host starts can still
   * kill it.
   */
  readonly onSpawn?: SpawnHook;
}

/** Long enough for a host built from source to start, and well inside a case's timeout. */
const ANNOUNCE_DEADLINE_MS = 30_000;

/**
 * Start the host on a directory and wait for its announcement. A host that
 * keeps the lock is unlocked before this answers: the launch secret is
 * presented once and the session cookie it is traded for is sent with every
 * request through `exchange`, beside the `Host` the host expects.
 *
 * A host that cannot be spawned, does not announce within the deadline, or
 * cannot be unlocked within it fails the start, and is killed first; one that
 * cannot be unlocked has exited before the start fails.
 */
export const startHost = async (
  command: HostCommand,
  launch: HostLaunch | StoreBackedLaunch,
  options: HostStartOptions = {},
): Promise<HostStart> => {
  const freeLoopbackPort = String(await freePort());
  if ('kind' in launch) {
    const named = command.argv.find((argument) => DIRECTORY_PLACEHOLDER.test(argument));
    if (named !== undefined) {
      throw new Error(
        `${command.name} runs no directory or build, but its command names ${named}`,
      );
    }
  }
  const values =
    'kind' in launch
      ? { port: freeLoopbackPort }
      : { directory: launch.directory, built: launch.built, port: freeLoopbackPort };
  const [program, ...args] = command.argv.map((argument) => substitute(argument, values));
  if (program === undefined) throw new Error(`The host command for ${command.name} is empty`);
  const deadlineMs = options.announceDeadlineMs ?? ANNOUNCE_DEADLINE_MS;
  const started = await startHostProcess(
    {
      name: command.name,
      program,
      args,
      cwd: command.cwd,
      env: command.env,
      stdin: 'pipe',
    },
    {
      readStartupMessage: readJsonAnnouncement,
      startupDeadlineMs: deadlineMs,
      // A host that refused exits by itself; one that stays up has broken the contract.
      refusedExitDeadlineMs: REFUSED_EXIT_DEADLINE_MS,
      onSpawn: options.onSpawn,
    },
  );
  if (started.kind === 'refused') return started;
  const { message: announcement, process: hostProcess } = started;
  const { port, secret } = announcement;
  const hostHeader = `127.0.0.1:${String(port)}`;
  const sendRaw = (wire: WireRequest): Promise<Response> => sendOnWire(port, wire);
  let cookie: string | undefined;
  if (secret !== undefined) {
    let launchTimer: NodeJS.Timeout | undefined;
    const launchDeadline = new Promise<never>((_, reject) => {
      launchTimer = setTimeout(() => {
        reject(
          new Error(
            `${command.name} did not answer its launch secret within ${String(deadlineMs)}ms\n${hostProcess.stderr()}`,
          ),
        );
      }, deadlineMs);
    });
    try {
      const launched = await Promise.race([
        sendRaw({
          method: 'GET',
          target: `/?launch=${encodeURIComponent(secret)}`,
          headers: { host: hostHeader },
        }),
        launchDeadline,
      ]);
      cookie = sessionCookieOf(launched);
      if (launched.status !== 302 || cookie === undefined) {
        throw new Error(
          `${command.name} answered ${String(launched.status)} to its own launch secret`,
        );
      }
    } catch (error) {
      await hostProcess.killAndWait();
      throw error;
    } finally {
      clearTimeout(launchTimer);
    }
  }
  const exchange: Exchange = async (request) => {
    const url = new URL(request.url);
    const headers = headersOf(request);
    headers['host'] = hostHeader;
    if (cookie !== undefined) headers['cookie'] = cookie;
    const body = request.body === null ? undefined : new Uint8Array(await request.arrayBuffer());
    const wire: WireRequest = {
      method: request.method,
      target: url.pathname + url.search,
      headers,
    };
    return sendRaw(body === undefined ? wire : { ...wire, body });
  };
  return {
    kind: 'listening',
    host: {
      origin: `http://${hostHeader}`,
      exchange,
      port,
      secret,
      sessionCookie: cookie,
      hostHeader,
      sendRaw,
      ...hostProcess,
    },
  };
};
