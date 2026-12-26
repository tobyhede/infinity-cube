import { existsSync } from 'node:fs';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spaceFileSchema } from '@project/core';
import { freePort } from '@project/host-process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  layOutAsAggregate,
  startDevelopmentHost,
  type DevelopmentHost,
  type DevelopmentHostOptions,
  type DevelopmentStore,
} from '../../packages/app/development-host';
import { readAggregate } from '../support/directory-source';
import {
  isAlive,
  STAND_IN_RUST_CLI,
  standInAnswerSchema,
  type StandInAnswer,
} from '../support/stand-in-rust-cli';

/**
 * The pair of hosts a `pnpm dev*` script runs (Storage ST-133), with a stand-in
 * for the Rust CLI and a real Vite host on a free port.
 */

const hosts: DevelopmentHost[] = [];
const scratch: string[] = [];
const kills: (() => void)[] = [];
afterEach(async () => {
  for (const host of hosts.splice(0)) await host.stop();
  for (const kill of kills.splice(0)) kill();
  for (const directory of scratch.splice(0)) {
    // Vite's optimizer may still write its cache for a moment once Vite has closed.
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

const scratchDirectory = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'development-host-test-'));
  scratch.push(directory);
  return directory;
};

const start = async (
  store: DevelopmentStore,
  options: Pick<Partial<DevelopmentHostOptions>, 'port' | 'env' | 'viteCloseDeadlineMs'> = {},
): Promise<{ readonly host: DevelopmentHost; readonly port: number }> => {
  const port = options.port ?? (await freePort());
  const host = await startDevelopmentHost(store, {
    port,
    cli: STAND_IN_RUST_CLI,
    env: options.env,
    viteCloseDeadlineMs: options.viteCloseDeadlineMs,
    onSpawn: (kill) => kills.push(kill),
    vite: { cacheDir: join(await scratchDirectory(), 'vite'), logLevel: 'silent' },
  });
  return { host, port };
};

const tracked = async (store: DevelopmentStore, env?: Record<string, string>) => {
  const started = await start(store, env === undefined ? {} : { env });
  hosts.push(started.host);
  return started;
};

const answered = async (port: number): Promise<StandInAnswer> =>
  standInAnswerSchema.parse(
    await (await fetch(`http://localhost:${String(port)}/api/spaces`)).json(),
  );

/** The status of a request for `path` that names `host`, which `fetch` cannot send. */
const statusNaming = (host: string, port: number, path: string): Promise<number | undefined> =>
  new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      { host: 'localhost', port, path, headers: { host }, agent: false },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    outgoing.once('error', reject);
    outgoing.end();
  });

const sourceAggregate = async (): Promise<string> => {
  const directory = await scratchDirectory();
  await writeFile(join(directory, 'aggregate.json'), '{"tracked":true}');
  return directory;
};

/**
 * A log the stand-in's `init` writes, and the temporary directory of the one
 * start it was given to. Other development hosts may make and remove theirs in
 * the same place meanwhile, so a test looks only for its own.
 */
const initializationLog = async () => {
  const log = join(await scratchDirectory(), 'initialized');
  const madeDirectory = async (): Promise<string> => {
    const [aggregate, ...others] = (await readFile(log, 'utf8')).trimEnd().split('\n');
    if (aggregate === undefined || others.length > 0) throw new Error('Expected one `init`');
    return dirname(aggregate);
  };
  return { env: { STAND_IN_INITIALIZED: log }, madeDirectory };
};

describe('a development host over a directory', () => {
  it('passes server requests to the Rust host and serves the application from source', async () => {
    const { port } = await tracked({ kind: 'copy', from: await sourceAggregate() });

    expect((await answered(port)).verb).toBe('run');
    const page = await fetch(`http://localhost:${String(port)}/`);
    expect(await page.text()).toContain('/src/main.tsx');
  });

  it('refuses a Host that is not a loopback one before Vite checks it', async () => {
    const { port } = await tracked({ kind: 'init' });

    // Vite's own refusal is a 403, which its middleware gives whatever it is handed.
    expect(await statusNaming('rebound.example', port, '/src/main.tsx')).toBe(403);
    expect(await statusNaming('rebound.example', port, '/api/spaces')).toBe(421);
  });

  it('keeps hot reload: Vite answers its own client and update socket', async () => {
    const { port } = await tracked({ kind: 'init' });

    const client = await (await fetch(`http://localhost:${String(port)}/@vite/client`)).text();
    const token = /wsToken = "([^"]+)"/u.exec(client)?.[1];
    const socket = new WebSocket(
      `ws://localhost:${String(port)}/?token=${String(token)}`,
      'vite-hmr',
    );
    const first = await new Promise((resolve, reject) => {
      socket.addEventListener('message', ({ data }) => resolve(data), { once: true });
      socket.addEventListener('error', () => reject(new Error('The update socket failed')), {
        once: true,
      });
    });
    socket.close();

    expect(first).toBe('{"type":"connected"}');
  });

  it('never writes the directory it copies, and leaves nothing behind once stopped', async () => {
    const source = await sourceAggregate();
    const { host, port } = await start({ kind: 'copy', from: source });
    const { pid, subject } = await answered(port);
    expect(subject).not.toBe(source);
    expect(await readdir(subject)).toEqual(['aggregate.json', 'edited.json']);

    await host.stop();

    expect(await readdir(source)).toEqual(['aggregate.json']);
    expect(isAlive(pid)).toBe(false);
    expect(existsSync(subject)).toBe(false);
  });

  it('refuses a taken port rather than moving to the next, leaving nothing behind', async () => {
    const taken = createServer();
    await new Promise<void>((resolve) => taken.listen(0, 'localhost', resolve));
    const address = taken.address();
    if (!(address instanceof Object)) throw new Error('Expected a port');
    const { env, madeDirectory } = await initializationLog();
    try {
      await expect(start({ kind: 'init' }, { port: address.port, env })).rejects.toThrow(
        /already in use/,
      );
    } finally {
      taken.close();
    }

    expect(existsSync(await madeDirectory())).toBe(false);
  });

  it('stops the Rust process, and says so, when Vite does not close in time', async () => {
    const { host, port } = await start({ kind: 'init' }, { viteCloseDeadlineMs: 50 });
    const { pid, subject } = await answered(port);
    const close = host.server.close.bind(host.server);
    // As it is while a transform or a plugin hook Vite waits for never settles.
    host.server.close = () => new Promise(() => undefined);
    try {
      await expect(host.stop()).rejects.toThrow('Vite did not close within 50ms');
    } finally {
      await close();
    }

    expect(isAlive(pid)).toBe(false);
    expect(existsSync(subject)).toBe(false);
  });

  it('reports a Rust process that ends unasked', async () => {
    const { host, port } = await start({ kind: 'init' });

    await fetch(`http://localhost:${String(port)}/api/exit`).catch(() => undefined);

    expect(await host.rustExited).toBe(7);
    await expect(host.stop()).rejects.toThrow(/exited 7/);
  });
});

const BUILD = /cargo build -p infinity-cube --locked/;

describe('a development host whose Rust host cannot start', () => {
  it('names the build when the binary is missing', async () => {
    await expect(
      startDevelopmentHost(
        { kind: 'init' },
        { port: await freePort(), cli: [join(tmpdir(), 'no-such-infinity-cube')] },
      ),
    ).rejects.toThrow(BUILD);
  });

  it('names the refusal and the build when the CLI refuses', async () => {
    const { env, madeDirectory } = await initializationLog();

    const failure = start({ kind: 'init' }, { env: { ...env, STAND_IN_REFUSE: 'run' } });

    await expect(failure).rejects.toThrow('run refused');
    await expect(failure).rejects.toThrow(BUILD);
    expect(existsSync(await madeDirectory())).toBe(false);
  });
});

describe('the port of the Rust host behind a development host', () => {
  it.each<{ readonly verb: string; readonly store: DevelopmentStore }>([
    { verb: 'run', store: { kind: 'init' } },
    { verb: 'serve', store: { kind: 'database', store: 'postgres', migrate: false } },
  ])(
    'is the one `$verb` picks and announces, so nothing can take it first',
    async ({ verb, store }) => {
      const { port } = await tracked(store);

      expect(await answered(port)).toMatchObject({ verb, askedPort: null });
    },
  );
});

/** A file a stand-in `migrate` appends what it was asked to. */
const migrationLog = async (): Promise<string> => join(await scratchDirectory(), 'migrated');

describe('a development host over a database', () => {
  it('serves nothing, and names the build, when the migration fails', async () => {
    await expect(
      start(
        { kind: 'database', store: 'sqlite', migrate: true },
        { env: { STAND_IN_REFUSE: 'migrate' } },
      ),
    ).rejects.toThrow(/^infinity-cube migrate exited 1[^]*cargo build -p infinity-cube --locked/);
  });

  it('migrates the SQLite file, then serves that same file', async () => {
    const log = await migrationLog();
    const { port } = await tracked(
      { kind: 'database', store: 'sqlite', migrate: true },
      { SQLITE_PATH: '/data/infinity-cube.db', STAND_IN_MIGRATED: log },
    );

    expect(await readFile(log, 'utf8')).toBe('--store sqlite /data/infinity-cube.db\n');
    expect(await answered(port)).toMatchObject({
      verb: 'serve',
      subject: 'sqlite',
      sqlitePath: '/data/infinity-cube.db',
    });
  });

  it('serves PostgreSQL unmigrated, from the root whose .env names the database', async () => {
    const log = await migrationLog();
    const { port } = await tracked(
      { kind: 'database', store: 'postgres', migrate: false },
      { STAND_IN_MIGRATED: log },
    );

    expect(existsSync(log)).toBe(false);
    expect(await answered(port)).toMatchObject({
      verb: 'serve',
      subject: 'postgres',
      cwd: fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/u, ''),
    });
  });
});

describe('a single Space directory, as `pnpm roadmap:space` writes', () => {
  it('is run as an Aggregate of that Space alone, its assets included', async () => {
    const example = fileURLToPath(new URL('../../packages/app/example', import.meta.url));
    const directory = join(await scratchDirectory(), 'aggregate');
    await cp(example, directory, { recursive: true });

    await layOutAsAggregate(directory);

    const mintsNothing = (): never => {
      throw new Error('The example names every identity it needs');
    };
    const space = spaceFileSchema.parse(
      JSON.parse(await readFile(join(example, 'space.json'), 'utf8')),
    );
    const resourceFiles = await readdir(join(example, 'resources'));
    const aggregate = await readAggregate(directory, mintsNothing);
    expect(aggregate.metaSpaceId).toBe(space.id);
    expect(aggregate.spaces.map(({ document }) => document.title)).toEqual([space.title]);
    expect(aggregate.spaces.map(({ document }) => document.maps?.map(({ id }) => id))).toEqual([
      space.maps?.map(({ id }) => id),
    ]);
    expect(aggregate.spaces.map(({ resources }) => resources.length)).toEqual([
      resourceFiles.length,
    ]);
    expect(aggregate.assets.length).toBeGreaterThan(0);
  });
});
