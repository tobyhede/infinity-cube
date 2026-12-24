import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DEVELOPMENT_DIRECTORY_PREFIX } from '../../packages/app/development-host';
import { E2E_DIRECTORY_PREFIX, RUST_CLI } from '../../packages/app/e2e/rust-host';

/**
 * `scripts/check-e2e-leftovers.sh`, which each CI `e2e` shard runs after
 * `pnpm e2e`: it fails the shard on any `infinity-cube` process or
 * `infinity-cube-e2e-*` or `infinity-cube-dev-*` directory the run left. Driven here over a stand-in
 * `/proc` and temporary directory: the process table is what the script
 * reads, not this machine's processes. The stand-ins are named by the e2e
 * host's own constants, so renaming either without the script fails here.
 */

const script = fileURLToPath(new URL('../../scripts/check-e2e-leftovers.sh', import.meta.url));

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const scratch = () => {
  const root = mkdtempSync(join(tmpdir(), 'check-e2e-leftovers-'));
  roots.push(root);
  const proc = join(root, 'proc');
  const temp = join(root, 'tmp');
  mkdirSync(proc);
  mkdirSync(temp);
  return { proc, temp };
};

/** A process in the stand-in `/proc`, its arguments NUL-separated as Linux writes them. */
const processWith = (proc: string, pid: number, argv: readonly string[]): void => {
  mkdirSync(join(proc, String(pid)));
  writeFileSync(join(proc, String(pid), 'cmdline'), `${argv.join('\0')}\0`);
};

const check = (proc: string, temp: string) => {
  const ran = spawnSync('/bin/sh', [script, proc, temp], {
    encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin' },
  });
  return { status: ran.status, output: `${ran.stdout}${ran.stderr}` };
};

describe('check-e2e-leftovers', () => {
  it('passes a run that left nothing behind', () => {
    const { proc, temp } = scratch();
    processWith(proc, 1, ['/sbin/docker-init', '--', 'tail', '-f', '/dev/null']);

    expect(check(proc, temp)).toEqual({ status: 0, output: '' });
  });

  it('fails on a Rust host that outlived the run, naming it', () => {
    const { proc, temp } = scratch();
    processWith(proc, 1, ['/sbin/docker-init']);
    processWith(proc, 4242, [RUST_CLI, 'run', '--no-open']);

    const result = check(proc, temp);

    expect(result.status).toBe(1);
    expect(result.output).toContain('A Rust host outlived the run');
    expect(result.output).toContain('4242');
  });

  // `e2e/development-host.spec.ts` runs a development script's host.
  it.each([
    ['a test’s host', E2E_DIRECTORY_PREFIX],
    ['a development host', DEVELOPMENT_DIRECTORY_PREFIX],
  ])('fails on a temporary directory of %s that outlived the run, naming it', (_, prefix) => {
    const { proc, temp } = scratch();
    mkdirSync(join(temp, `${prefix}abc`));

    const result = check(proc, temp);

    expect(result.status).toBe(1);
    expect(result.output).toContain(`${prefix}abc`);
  });
});
