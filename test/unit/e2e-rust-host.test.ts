import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { startE2eRustHost, type E2eRustHost } from '../../packages/app/e2e/rust-host';

/**
 * The `infinity-cube` process one browser test owns (`packages/app/e2e/rust-host.ts`),
 * driven here with a stand-in CLI under Node so no Rust build is needed: it
 * answers `init <dir>` by writing `aggregate.json`, and `run <dir> --port <port>
 * --no-open` by serving its pid and the directory it runs, writing an Edit
 * into that directory, and exiting zero on SIGINT, as the real one does.
 */
const STAND_IN = String.raw`
const fs = require('node:fs');
const path = require('node:path');
const [verb, directory, ...rest] = process.argv.slice(1);
if (verb === 'init') {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'aggregate.json'), '{"initialized":true}');
  process.exit(Number(process.env.STAND_IN_INIT_EXIT ?? 0));
}
if (process.env.STAND_IN_REFUSE) {
  console.log(JSON.stringify({ kind: 'refused', message: process.env.STAND_IN_REFUSE }));
  process.exit(1);
}
const port = Number(rest[rest.indexOf('--port') + 1]);
if (!rest.includes('--no-open')) process.exit(2);
fs.writeFileSync(path.join(directory, 'edited.json'), '{}');
const server = require('node:http').createServer((_, response) =>
  response.end(JSON.stringify({ pid: process.pid, directory })));
server.listen(port, '127.0.0.1', () => console.log(JSON.stringify({ kind: 'listening', port })));
process.on('SIGINT', () => { server.close(); process.exit(Number(process.env.STAND_IN_STOP_EXIT ?? 0)); });
`;

const standIn = [process.execPath, '-e', STAND_IN];

const scratch: string[] = [];
afterAll(async () => {
  await Promise.all(scratch.map((directory) => rm(directory, { recursive: true, force: true })));
});

const kills: (() => void)[] = [];
afterEach(() => {
  for (const kill of kills.splice(0)) kill();
  delete process.env['STAND_IN_REFUSE'];
  delete process.env['STAND_IN_STOP_EXIT'];
  delete process.env['STAND_IN_INIT_EXIT'];
});

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const start = (aggregate: Parameters<typeof startE2eRustHost>[0]): Promise<E2eRustHost> =>
  startE2eRustHost(aggregate, { cli: standIn, onSpawn: (kill) => kills.push(kill) });

/** What the stand-in answers: its pid and the directory it runs. */
const servedSchema = z.object({ pid: z.number().int(), directory: z.string() });

const served = async (host: E2eRustHost) => {
  const response = await fetch(`http://127.0.0.1:${String(host.port)}/`);
  return servedSchema.parse(await response.json());
};

const sourceAggregate = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'e2e-rust-host-source-'));
  scratch.push(directory);
  await writeFile(join(directory, 'aggregate.json'), '{"tracked":true}');
  return directory;
};

describe('a browser test’s Rust host over a copy of an Aggregate', () => {
  it('runs a fresh copy, so its Edits never reach the source directory', async () => {
    const source = await sourceAggregate();
    const host = await start({ kind: 'copy', from: source });
    try {
      const { directory } = await served(host);
      expect(directory).not.toBe(source);
      expect(await readFile(join(directory, 'aggregate.json'), 'utf8')).toBe('{"tracked":true}');
      expect(existsSync(join(directory, 'edited.json'))).toBe(true);
      expect(await readdir(source)).toEqual(['aggregate.json']);
    } finally {
      await host.stop();
    }
  });

  it('gives two hosts over one source two separate copies', async () => {
    const source = await sourceAggregate();
    const first = await start({ kind: 'copy', from: source });
    const second = await start({ kind: 'copy', from: source });
    try {
      expect((await served(first)).directory).not.toBe((await served(second)).directory);
    } finally {
      await first.stop();
      await second.stop();
    }
  });

  it('stops its process and removes its copy', async () => {
    const host = await start({ kind: 'copy', from: await sourceAggregate() });
    const { pid, directory } = await served(host);

    await host.stop();

    expect(isAlive(pid)).toBe(false);
    expect(existsSync(directory)).toBe(false);
  });

  it('removes its copy even when the process exits non-zero on stop, and says so', async () => {
    process.env['STAND_IN_STOP_EXIT'] = '1';
    const host = await start({ kind: 'copy', from: await sourceAggregate() });
    const { directory } = await served(host);

    await expect(host.stop()).rejects.toThrow(/exited 1/);

    expect(existsSync(directory)).toBe(false);
  });
});

describe('a browser test’s Rust host over a new Space', () => {
  it('runs a directory `init` wrote', async () => {
    const host = await start({ kind: 'init' });
    try {
      const { directory } = await served(host);
      expect(await readFile(join(directory, 'aggregate.json'), 'utf8')).toBe(
        '{"initialized":true}',
      );
    } finally {
      await host.stop();
    }
  });

  it('fails when `init` fails, leaving no directory behind', async () => {
    process.env['STAND_IN_INIT_EXIT'] = '1';
    const before = await e2eDirectories();

    await expect(start({ kind: 'init' })).rejects.toThrow(/init .* exited 1/);

    expect(await e2eDirectories()).toEqual(before);
  });
});

/** The temporary directories these hosts make, by the prefix they share. */
const e2eDirectories = async (): Promise<string[]> =>
  (await readdir(tmpdir())).filter((name) => name.startsWith('infinity-cube-e2e-')).sort();

describe('a Rust host that cannot start', () => {
  it('fails with its refusal and leaves no directory behind', async () => {
    process.env['STAND_IN_REFUSE'] = 'The directory holds no aggregate';
    const before = await e2eDirectories();

    await expect(start({ kind: 'copy', from: await sourceAggregate() })).rejects.toThrow(
      /refused to start: The directory holds no aggregate/,
    );

    expect(await e2eDirectories()).toEqual(before);
  });

  it('names the build to run when the CLI has not been built', async () => {
    const missing = join(tmpdir(), 'no-such-infinity-cube');

    await expect(startE2eRustHost({ kind: 'init' }, { cli: [missing] })).rejects.toThrow(
      /cargo build -p infinity-cube --locked/,
    );
  });
});

describe('a test process that exits without stopping its host', () => {
  // Playwright ends a worker whose fixture timed out, or that a test crashed,
  // without running the fixture's teardown; the host it started would be left
  // running over a directory nobody removes.
  it('takes its process and directory with it', async () => {
    const module = fileURLToPath(new URL('../../packages/app/e2e/rust-host.ts', import.meta.url));
    const script = `
      const { startE2eRustHost } = await import(${JSON.stringify(module)});
      const host = await startE2eRustHost({ kind: 'init' }, { cli: ${JSON.stringify(standIn)} });
      const answer = await (await fetch('http://127.0.0.1:' + host.port + '/')).text();
      console.log(answer);
      process.exit(3);
    `;
    const child = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', script],
      {
        encoding: 'utf8',
        timeout: 30_000,
      },
    );
    expect(child.status, child.stderr).toBe(3);
    const { pid, directory } = servedSchema.parse(JSON.parse(child.stdout.trim()));
    scratch.push(join(directory, '..'));
    kills.push(() => {
      if (isAlive(pid)) process.kill(pid, 'SIGKILL');
    });

    await expect.poll(() => isAlive(pid)).toBe(false);
    expect(existsSync(directory)).toBe(false);
  });
});
