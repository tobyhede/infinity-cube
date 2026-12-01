import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { expect, it } from 'vitest';

const publish = resolve(import.meta.dirname, '../../release/publish-main-preview.sh');

it.each([
  { lookupError: 'HTTP 503: Service Unavailable', expectCreate: false },
  { lookupError: 'release not found', expectCreate: true },
])(
  'decides whether to create a draft after "$lookupError"',
  async ({ lookupError, expectCreate }) => {
    const directory = await mkdtemp(join(tmpdir(), 'infinity-cube-publish-'));
    try {
      await writeFile(
        join(directory, 'gh'),
        [
          '#!/bin/sh',
          'echo "$1 $2" >> calls',
          'if [ "$1 $2" = "release view" ]; then echo "$LOOKUP_ERROR" >&2; fi',
          'exit 1',
        ].join('\n'),
        { mode: 0o755 },
      );
      const run = spawnSync('bash', [publish], {
        cwd: directory,
        encoding: 'utf8',
        env: {
          PATH: [directory, '/usr/bin', '/bin'].join(delimiter),
          SOURCE: 'a'.repeat(40),
          VERSION: '0.1.0-preview.2',
          GITHUB_REPOSITORY: 'owner/repo',
          GITHUB_RUN_ID: '123',
          GITHUB_SERVER_URL: 'https://github.com',
          LOOKUP_ERROR: lookupError,
        },
      });
      expect(run.status).toBe(1);
      const calls = (await readFile(join(directory, 'calls'), 'utf8')).trim().split('\n');
      expect(calls).toEqual(expectCreate ? ['release view', 'release create'] : ['release view']);
      if (!expectCreate) expect(run.stderr).toContain(lookupError);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);
