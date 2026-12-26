import { request as httpRequest, type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import {
  freePort,
  readStartupMessage,
  startHostProcess,
  type HostProcess,
  type SpawnHook,
} from '@project/host-process';
import { z } from 'zod';
import type { ConformanceHost, Exchange } from './host';

/**
 * A host run as its own process, driven the way a supervisor and a terminal
 * drive one: started on a directory, found through the one line it
 * announces, reached over loopback HTTP, and stopped by SIGINT. `README.md` beside this file states the contract a host
 * command must keep, in words that do not depend on the language it is written
 * in. Spawning, reading the line and the deadlines are `@project/host-process`,
 * which the browser suites' Rust hosts share (`test/unit/e2e-rust-host.test.ts`
 * drives them).
 */

/**
 * How to start a host, and what JSON naming one holds. `argv` is the program
 * and its arguments, in which the suite replaces three placeholders:
 * `{directory}` with the Aggregate directory to run, `{port}` with a free
 * loopback port the suite chose, and `{built}` with the stand-in build
 * (`fixture.ts`). A host that takes no `{built}` carries its own build, and the
 * suite checks only the shell's transport. An unknown key fails rather than
 * being dropped. The restart proofs read their own host command through this
 * schema too (`test/support/restart-proof-host.ts`).
 */
export const hostCommandSchema = z.strictObject({
  /** A name for the host in test titles. */
  name: z.string().min(1),
  argv: z.array(z.string()).min(1).readonly(),
  cwd: z.string().optional(),
  /**
   * Variables set in the host's environment, over the suite's own, which the
   * host otherwise inherits.
   */
  env: z.record(z.string(), z.string()).optional(),
});

export type HostCommand = Readonly<z.infer<typeof hostCommandSchema>>;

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
 * other than the URL's, and the `Host` cases must.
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

/** A host process the suite started, listening. */
export interface RunningHost extends ConformanceHost, HostProcess {
  readonly port: number;
  /** The `Host` every request names: `127.0.0.1:<port>`. */
  readonly hostHeader: string;
  /** Sends a request exactly as written, with no `Host` added. */
  readonly sendRaw: (wire: WireRequest) => Promise<Response>;
}

export type HostStart =
  | { readonly kind: 'listening'; readonly host: RunningHost }
  | {
      readonly kind: 'refused';
      /** The refusal the host announced, if it announced one before its output ended. */
      readonly message: string | undefined;
      readonly exitCode: number | null;
      readonly stderr: string;
    };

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
 * store (a restart proof's, `test/support/restart-proof-host.ts`): its
 * command names `{port}` alone, and one naming `{directory}` or `{built}` fails
 * the start before anything is spawned.
 */
export const STORE_BACKED_LAUNCH = { kind: 'store-backed' } as const;
export type StoreBackedLaunch = typeof STORE_BACKED_LAUNCH;

/** A placeholder a store-backed launch has no value for. */
export const DIRECTORY_PLACEHOLDER = /\{(directory|built)\}/;

export interface HostStartOptions {
  /** How long the host has to announce itself before the suite kills it. */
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
 * cannot be spawned, or does not announce within the deadline, fails the
 * start, and is killed first.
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
  const started = await startHostProcess(
    {
      name: command.name,
      program,
      args,
      cwd: command.cwd,
      env: command.env,
    },
    {
      readStartupMessage,
      startupDeadlineMs: options.announceDeadlineMs ?? ANNOUNCE_DEADLINE_MS,
      // A host that refused exits by itself; one that stays up has broken the contract.
      refusedExitDeadlineMs: REFUSED_EXIT_DEADLINE_MS,
      onSpawn: options.onSpawn,
    },
  );
  if (started.kind === 'refused') return started;
  const { message, process: hostProcess } = started;
  const { port } = message;
  const hostHeader = `127.0.0.1:${String(port)}`;
  const sendRaw = (wire: WireRequest): Promise<Response> => sendOnWire(port, wire);
  const exchange: Exchange = async (request) => {
    const url = new URL(request.url);
    const headers = { ...Object.fromEntries(request.headers), host: hostHeader };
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
      hostHeader,
      sendRaw,
      ...hostProcess,
    },
  };
};
