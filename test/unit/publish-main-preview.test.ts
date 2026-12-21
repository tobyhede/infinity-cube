import { execFileSync, spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';

const publish = resolve(import.meta.dirname, '../../release/publish-main-preview.sh');
const installer = resolve(import.meta.dirname, '../../release/install.sh');

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function executable(directory: string, name: string, lines: readonly string[]) {
  const file = join(directory, name);
  await writeFile(file, ['#!/bin/sh', ...lines].join('\n'));
  await chmod(file, 0o755);
}

// A repository whose one commit was made late on 4 December UTC, which is
// 5 December in the committer's own zone.
async function sourceCommit(): Promise<{ directory: string; source: string; tag: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'infinity-cube-publish-'));
  directories.push(directory);
  execFileSync('git', ['init', '--quiet'], { cwd: directory });
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.com',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '--allow-empty',
      '-m',
      'fixture',
    ],
    {
      cwd: directory,
      env: { ...process.env, GIT_COMMITTER_DATE: '2026-12-05T01:00:00+11:00' },
    },
  );
  const source = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: directory,
    encoding: 'utf8',
  }).trim();
  return { directory, source, tag: `main-preview-2026-12-04-${source.slice(0, 8)}` };
}

// The gh stand-in records each call, and the arguments of `release create`.
// `release view` prints VIEW when it is set, and otherwise fails with
// LOOKUP_ERROR; every other call fails. curl fails too, so a run that reaches
// the public download check stops there.
async function runPublish(
  directory: string,
  source: string,
  settings: { readonly lookupError?: string; readonly view?: string },
) {
  await executable(directory, 'gh', [
    'echo "$1 $2 $3" >> calls',
    `if [ "$1 $2" = "release create" ]; then printf '%s\\n' "$@" > create-args; fi`,
    'if [ "$1 $2" = "release view" ] && [ -n "$VIEW" ]; then echo "$VIEW"; exit 0; fi',
    'if [ "$1 $2" = "release view" ]; then echo "$LOOKUP_ERROR" >&2; fi',
    'exit 1',
  ]);
  await executable(directory, 'sha256sum', ['echo "sum  $1"']);
  await executable(directory, 'curl', ['exit 22']);
  const run = spawnSync('bash', [publish], {
    cwd: directory,
    encoding: 'utf8',
    env: {
      PATH: [directory, '/usr/bin', '/bin'].join(delimiter),
      SOURCE: source,
      VERSION: '0.1.0-preview.2',
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_RUN_ID: '123',
      GITHUB_SERVER_URL: 'https://github.com',
      LOOKUP_ERROR: settings.lookupError ?? '',
      VIEW: settings.view ?? '',
    },
  });
  const calls = (await readFile(join(directory, 'calls'), 'utf8')).trim().split('\n');
  return { run, calls };
}

it.each([
  { lookupError: 'HTTP 503: Service Unavailable', expectCreate: false },
  { lookupError: 'release not found', expectCreate: true },
])(
  'decides whether to create a draft after "$lookupError"',
  async ({ lookupError, expectCreate }) => {
    const { directory, source, tag } = await sourceCommit();
    const { run, calls } = await runPublish(directory, source, { lookupError });
    expect(run.status).toBe(1);
    expect(calls).toEqual(
      expectCreate ? [`release view ${tag}`, `release create ${tag}`] : [`release view ${tag}`],
    );
    if (expectCreate) {
      const args = (await readFile(join(directory, 'create-args'), 'utf8')).split('\n');
      expect(args[args.indexOf('--title') + 1]).toBe(
        `Desktop preview 2026-12-04 (${source.slice(0, 8)})`,
      );
    } else {
      expect(run.stderr).toContain(lookupError);
      expect(run.stderr).not.toContain('targets');
    }
  },
);

it.each(['main', 'b'.repeat(40)])('refuses an existing release that targets %s', async (target) => {
  const { directory, source, tag } = await sourceCommit();
  const { run, calls } = await runPublish(directory, source, { view: `false ${target}` });
  expect(run.status).toBe(1);
  expect(run.stderr).toContain(`Release ${tag} targets ${target}, not ${source}`);
  expect(calls).toEqual([`release view ${tag}`]);
});

it.each([
  { draft: true, expected: ['view', 'upload'] },
  { draft: false, expected: ['view'] },
])('reuses its own release when draft is $draft', async ({ draft, expected }) => {
  const { directory, source, tag } = await sourceCommit();
  const { calls } = await runPublish(directory, source, { view: `${draft} ${source}` });
  // A draft gets its uploads, and a published build goes straight to the check.
  expect(calls).toEqual(expected.map((call) => `release ${call} ${tag}`));
});

// install.sh and this script each build the tag; this ties the two together.
it('names the release that the installer looks for', async () => {
  const { directory, source, tag } = await sourceCommit();
  const { calls } = await runPublish(directory, source, { lookupError: 'HTTP 503' });
  expect(calls).toEqual([`release view ${tag}`]);

  // GitHub's Atom feed gives the committer date in UTC.
  const date = execFileSync(
    'git',
    ['show', '-s', '--format=%cd', '--date=format-local:%Y-%m-%dT%H:%M:%SZ', source],
    { cwd: directory, encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } },
  ).trim();
  const tools = join(directory, 'tools');
  await mkdir(tools);
  await executable(tools, 'uname', ['case "$1" in -s) echo Darwin ;; -m) echo arm64 ;; esac']);
  for (const name of ['hdiutil', 'ditto', 'codesign']) await executable(tools, name, ['exit 1']);
  await executable(tools, 'curl', [
    'while [ $# -gt 0 ]; do case "$1" in -D) shift 2 ;; -o) out="$2"; shift 2 ;; -*) shift ;; *) url="$1"; shift ;; esac; done',
    'echo "$url" >> "$HOME/urls"',
    'case "$url" in',
    '*/commits/desktop-preview.atom)' +
      ` echo '<entry><id>tag:github.com,2008:Grit::Commit/${source}</id><updated>${date}</updated></entry>' > "$out"; echo 200 ;;`,
    '*) echo 500 ;;',
    'esac',
  ]);
  const install = spawnSync('sh', [installer], {
    cwd: directory,
    encoding: 'utf8',
    env: {
      PATH: [tools, '/usr/bin', '/bin'].join(delimiter),
      HOME: directory,
      TMPDIR: directory,
      INFINITY_CUBE_REPO: 'owner/repo',
    },
  });
  expect(install.status).not.toBe(0);
  const urls = (await readFile(join(directory, 'urls'), 'utf8')).trim().split('\n');
  expect(urls).toContain(`https://github.com/owner/repo/releases/download/${tag}/VERSION`);
});
