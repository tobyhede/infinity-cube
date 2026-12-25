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
 * answers `init <dir>` by writing `aggregate.json` (or, with
 * `STAND_IN_INIT_HANG` naming a file, by writing its pid there and never
 * exiting), and `run <dir> --no-open` by serving its pid and the directory it
 * runs on a free port it picks itself, writing an Edit into that directory, and
 * exiting zero on SIGINT, as the real one does. With `STAND_IN_PORT_TAKEN`, a
 * port `--port` names is refused as taken.
 */
const STAND_IN = String.raw`
const fs = require('node:fs');
const path = require('node:path');
const [verb, directory, ...rest] = process.argv.slice(1);
if (verb === 'init') {
  if (process.env.STAND_IN_INIT_HANG) {
    fs.writeFileSync(process.env.STAND_IN_INIT_HANG, String(process.pid));
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
  }
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'aggregate.json'), '{"initialized":true}');
  process.exit(Number(process.env.STAND_IN_INIT_EXIT ?? 0));
}
if (process.env.STAND_IN_REFUSE) {
  console.log(JSON.stringify({ kind: 'refused', message: process.env.STAND_IN_REFUSE }));
  process.exit(1);
}
const port = rest.includes('--port') ? Number(rest[rest.indexOf('--port') + 1]) : 0;
if (port !== 0 && process.env.STAND_IN_PORT_TAKEN) {
  console.log(JSON.stringify({ kind: 'refused', message: 'port ' + port + ' is taken' }));
  process.exit(1);
}
if (!rest.includes('--no-open')) process.exit(2);
fs.writeFileSync(path.join(directory, 'edited.json'), '{}');
const server = require('node:http').createServer((_, response) =>
  response.end(JSON.stringify({ pid: process.pid, directory })));
server.listen(port, '127.0.0.1', () => console.log(JSON.stringify({ kind: 'listening', port: server.address().port })));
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
  delete process.env['STAND_IN_PORT_TAKEN'];
  delete process.env['STAND_IN_STOP_EXIT'];
  delete process.env['STAND_IN_INIT_EXIT'];
  delete process.env['STAND_IN_INIT_HANG'];
});

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const start = (
  aggregate: Parameters<typeof startE2eRustHost>[0],
  options: { readonly initDeadlineMs?: number } = {},
): Promise<E2eRustHost> =>
  startE2eRustHost(aggregate, { ...options, cli: standIn, onSpawn: (kill) => kills.push(kill) });

/** A file a hanging `init` writes its pid to, and the pid once it is there. */
const initPidFile = async (): Promise<{ file: string; pid: () => Promise<number> }> => {
  const directory = await mkdtemp(join(tmpdir(), 'e2e-rust-host-pid-'));
  scratch.push(directory);
  const file = join(directory, 'init.pid');
  const pid = async (): Promise<number> => {
    await expect.poll(() => existsSync(file)).toBe(true);
    return z.coerce
      .number()
      .int()
      .parse(await readFile(file, 'utf8'));
  };
  return { file, pid };
};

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

  it('runs the copy as amended before the run, and removes it on stop', async () => {
    const source = await sourceAggregate();
    const host = await start({
      kind: 'copy',
      from: source,
      amend: (directory) => writeFile(join(directory, 'amended.json'), '{}'),
    });
    const { directory } = await served(host);
    expect(existsSync(join(directory, 'amended.json'))).toBe(true);
    expect(await readdir(source)).toEqual(['aggregate.json']);

    await host.stop();

    expect(existsSync(directory)).toBe(false);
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

  it('leaves the process to pick its port, so no other can take it first', async () => {
    process.env['STAND_IN_PORT_TAKEN'] = '1';
    const host = await start({ kind: 'copy', from: await sourceAggregate() });
    try {
      expect(isAlive((await served(host)).pid)).toBe(true);
    } finally {
      await host.stop();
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

    await expect(start({ kind: 'init' })).rejects.toThrow(/^infinity-cube init exited 1/);

    expect(await e2eDirectories()).toEqual(before);
  });

  it('kills an `init` that does not exit in time, leaving no directory behind', async () => {
    const hang = await initPidFile();
    process.env['STAND_IN_INIT_HANG'] = hang.file;
    const before = await e2eDirectories();

    await expect(start({ kind: 'init' }, { initDeadlineMs: 500 })).rejects.toThrow(
      /^infinity-cube init did not exit within 500ms/,
    );

    expect(isAlive(await hang.pid())).toBe(false);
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

  it('takes an `init` still running, and its directory, with it', async () => {
    const module = fileURLToPath(new URL('../../packages/app/e2e/rust-host.ts', import.meta.url));
    const hang = await initPidFile();
    const before = await e2eDirectories();
    const script = `
      const { readFileSync, existsSync } = await import('node:fs');
      const { startE2eRustHost } = await import(${JSON.stringify(module)});
      void startE2eRustHost({ kind: 'init' }, { cli: ${JSON.stringify(standIn)} });
      const file = ${JSON.stringify(hang.file)};
      const waiting = setInterval(() => {
        if (!existsSync(file) || readFileSync(file, 'utf8') === '') return;
        clearInterval(waiting);
        process.exit(3);
      }, 20);
    `;
    const child = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', script],
      {
        encoding: 'utf8',
        timeout: 30_000,
        env: { ...process.env, STAND_IN_INIT_HANG: hang.file },
      },
    );
    expect(child.status, child.stderr).toBe(3);
    const pid = await hang.pid();
    kills.push(() => {
      if (isAlive(pid)) process.kill(pid, 'SIGKILL');
    });

    await expect.poll(() => isAlive(pid)).toBe(false);
    expect(await e2eDirectories()).toEqual(before);
  });
});
