import { spawnSync } from 'node:child_process';
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const release = resolve(import.meta.dirname, '../../release');
const manifest = resolve(release, '../Cargo.toml');
const tauriConfiguration = resolve(release, '../packages/desktop/src-tauri/tauri.conf.json');
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

async function executable(directory: string, name: string, body: string): Promise<void> {
  const file = join(directory, name);
  await writeFile(file, `#!/bin/sh\nset -eu\n${body}\n`);
  await chmod(file, 0o755);
}

async function desktopBuild(
  arch: 'arm64' | 'x86_64',
  codesign: string,
  mainBuild = false,
  bundleMinimumMacos = '15.2',
) {
  const version = /^version = "([^"]+)"$/m.exec(await readFile(manifest, 'utf8'))?.[1];
  if (!version) throw new Error('Cargo.toml does not declare a release version');

  const root = await mkdtemp(join(tmpdir(), 'infinity-cube-release-build-'));
  temporaryDirectories.push(root);
  const tools = join(root, 'bin');
  const scripts = join(root, 'release');
  const out = join(root, 'out');
  const target = arch === 'arm64' ? 'aarch64-apple-darwin' : 'x86_64-apple-darwin';
  const bundle = join(root, 'target', target, 'release', 'bundle');
  const app = join(bundle, 'macos', 'InfinityCube.app', 'Contents', 'MacOS');

  await Promise.all(
    [tools, scripts, app, join(bundle, 'dmg'), join(root, 'conformance', 'init', 'expected')].map(
      (directory) => mkdir(directory, { recursive: true }),
    ),
  );

  const build = await readFile(join(release, 'build.sh'), 'utf8');
  // PlistBuddy's absolute system path bypasses PATH even in a simulated build.
  await writeFile(
    join(scripts, 'build.sh'),
    build.replaceAll('/usr/libexec/PlistBuddy', 'PlistBuddy'),
  );
  await copyFile(join(release, 'install.sh'), join(scripts, 'install.sh'));
  await writeFile(join(root, '.node-version'), process.version.slice(1));
  await copyFile(manifest, join(root, 'Cargo.toml'));
  const configuration = join(root, 'packages', 'desktop', 'src-tauri');
  await mkdir(configuration, { recursive: true });
  await copyFile(tauriConfiguration, join(configuration, 'tauri.conf.json'));
  await writeFile(join(bundle, 'dmg', `InfinityCube_${version}_test.dmg`), 'disk image');
  await executable(
    app,
    'InfinityCube',
    'lock="$1/.infinity-cube.lock"; touch "$lock"; while [ -e "$lock" ]; do sleep 1; done',
  );
  await executable(tools, 'uname', `case "$1" in -s) echo Darwin ;; -m) echo ${arch} ;; esac`);
  await executable(tools, 'sysctl', 'exit 1');
  const tauriArguments = join(root, 'tauri-arguments');
  await executable(
    tools,
    'pnpm',
    'if [ "${4:-}" = tauri ] && [ "${5:-}" = build ]; then printf "%s\\n" "$@" >"$TAURI_ARGUMENTS"; fi',
  );
  await executable(tools, 'cargo', 'exit 0');
  await executable(tools, 'rustup', 'exit 0');
  await executable(
    tools,
    'PlistBuddy',
    `case "$2" in
  'Print CFBundleExecutable') echo InfinityCube ;;
  'Print CFBundleShortVersionString') echo ${version} ;;
  'Print CFBundleIdentifier') echo dev.infinitycube.desktop ;;
  'Print LSMinimumSystemVersion') echo ${bundleMinimumMacos} ;;
  *) exit 1 ;;
esac`,
  );
  await executable(
    tools,
    'hdiutil',
    `case "$1" in
  attach)
    shift
    while [ "$1" != -mountpoint ]; do shift; done
    mkdir -p "$2"
    cp -R "$BUILD_FIXTURE_APP" "$2/InfinityCube.app"
    ;;
  detach) rm -r "$2" ;;
esac`,
  );
  await executable(tools, 'ditto', 'cp -R "$1" "$2"');
  await executable(tools, 'codesign', codesign);

  const run = spawnSync('sh', [join(scripts, 'build.sh'), '--desktop', '--out', out], {
    cwd: root,
    encoding: 'utf8',
    timeout: 10_000,
    env: {
      PATH: `${tools}${delimiter}${process.env['PATH'] ?? '/usr/bin:/bin'}`,
      TMPDIR: root,
      HOME: root,
      BUILD_FIXTURE_APP: join(bundle, 'macos', 'InfinityCube.app'),
      TAURI_ARGUMENTS: tauriArguments,
      INFINITY_CUBE_MAIN_BUILD: mainBuild ? '1' : '',
    },
  });
  return { run, out, image: `InfinityCube-${version}-${target}.dmg`, tauriArguments };
}

describe('release/build.sh --desktop', () => {
  it('opens the disk image from a native Intel build before packing it', async () => {
    const { run, out, image, tauriArguments } = await desktopBuild('x86_64', 'exit 0');

    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain('It opened the Space');
    expect(await readFile(tauriArguments, 'utf8')).not.toContain('"updater":null');
    expect((await readdir(out)).sort()).toEqual([image, 'SHA256SUMS']);
  });

  it('removes the update endpoint from a build from main', async () => {
    const { run, tauriArguments } = await desktopBuild('x86_64', 'exit 0', true);

    expect(run.status, run.stderr).toBe(0);
    expect(await readFile(tauriArguments, 'utf8')).toContain(
      '--config\n{"plugins":{"updater":null}}',
    );
  });

  // The minimum macOS is declared in `tauri.conf.json` (UI-110) and takes
  // effect only as the bundle's own `LSMinimumSystemVersion`.
  it('refuses a bundle that declares another minimum macOS than the configuration', async () => {
    const { run, out } = await desktopBuild('x86_64', 'exit 0', false, '10.13');

    expect(run.status, run.stderr).toBe(1);
    expect(run.stderr).toContain('the application declares macOS 10.13 as its minimum, not 15.2');
    expect(await readdir(out)).toEqual([]);
  });

  it('leaves no release output after a failed smoke test', async () => {
    const { run, out } = await desktopBuild(
      'arm64',
      'echo "fixture rejected signature" >&2; exit 1',
    );

    expect(run.status, run.stderr).toBe(1);
    expect(run.stderr).toContain('fixture rejected signature');
    expect(await readdir(out)).toEqual([]);
  });
});

async function cliRun({
  mainBuild = false,
  pinnedNode = process.version.slice(1),
  pnpmRefusesNode = false,
  runningNode = process.version,
}: {
  mainBuild?: boolean;
  pinnedNode?: string;
  pnpmRefusesNode?: boolean;
  runningNode?: string;
} = {}) {
  const version = /^version = "([^"]+)"$/m.exec(await readFile(manifest, 'utf8'))?.[1];
  if (!version) throw new Error('Cargo.toml does not declare a release version');

  const root = await mkdtemp(join(tmpdir(), 'infinity-cube-release-build-'));
  temporaryDirectories.push(root);
  const tools = join(root, 'bin');
  const scripts = join(root, 'release');
  const out = join(root, 'out');
  const target = 'aarch64-apple-darwin';
  const binary = join(root, 'target', target, 'release');
  const packedName = `infinity-cube-${version}-${target}`;

  await Promise.all(
    [tools, scripts, binary].map((directory) => mkdir(directory, { recursive: true })),
  );
  await Promise.all([
    copyFile(join(release, 'build.sh'), join(scripts, 'build.sh')),
    copyFile(join(release, 'README.md'), join(scripts, 'README.md')),
    copyFile(manifest, join(root, 'Cargo.toml')),
    writeFile(join(root, '.node-version'), pinnedNode),
    writeFile(join(root, 'LICENSE-MIT'), 'MIT license'),
    writeFile(join(root, 'LICENSE-APACHE'), 'Apache license'),
    writeFile(join(binary, 'infinity-cube'), 'built CLI binary'),
    executable(tools, 'uname', 'case "$1" in -s) echo Darwin ;; -m) echo x86_64 ;; esac'),
    executable(tools, 'sysctl', 'exit 1'),
    executable(
      tools,
      'node',
      'if [ "$1" = --version ]; then printf "%s\\n" "$BUILD_FIXTURE_NODE"; else exit 1; fi',
    ),
    // As pnpm does under `engine-strict` when Node is older than the pin.
    executable(
      tools,
      'pnpm',
      pnpmRefusesNode
        ? 'if [ "$1" = install ]; then echo ERR_PNPM_UNSUPPORTED_ENGINE >&2; exit 1; fi'
        : 'exit 0',
    ),
    executable(tools, 'cargo', 'exit 0'),
    executable(tools, 'rustup', 'exit 0'),
  ]);

  const run = spawnSync('sh', [join(scripts, 'build.sh'), '--target', target, '--out', out], {
    cwd: root,
    encoding: 'utf8',
    timeout: 10_000,
    env: {
      PATH: `${tools}${delimiter}${process.env['PATH'] ?? '/usr/bin:/bin'}`,
      TMPDIR: root,
      BUILD_FIXTURE_NODE: runningNode,
      INFINITY_CUBE_COMMIT: 'test-main-commit',
      INFINITY_CUBE_MAIN_BUILD: mainBuild ? '1' : '',
    },
  });
  return { run, out, version, packedName };
}

async function cliBuild(mainBuild: boolean) {
  const { run, out, version, packedName } = await cliRun({ mainBuild });
  expect(run.status, run.stderr).toBe(0);
  const unpack = spawnSync(
    'tar',
    ['-xOf', join(out, `${packedName}.tar.gz`), `${packedName}/README.md`],
    { encoding: 'utf8' },
  );
  expect(unpack.status, unpack.stderr).toBe(0);
  return { readme: unpack.stdout, version };
}

describe('release/build.sh CLI archive README', () => {
  it('keeps the tagged install instructions for a preview release', async () => {
    const { readme, version } = await cliBuild(false);

    expect(readme).toContain(`releases/download/v${version}/install.sh`);
    expect(readme).toContain(`INFINITY_CUBE_VERSION=v${version} sh -s -- --cli`);
  });

  it('tells a tester how to run the included main build without pointing to a release tag', async () => {
    const { readme } = await cliBuild(true);

    expect(readme).not.toContain('releases/download/');
    expect(readme).toContain('./infinity-cube init my-space');
    expect(readme).toContain('./infinity-cube run my-space');
  });
});

// With `engine-strict=true` in `.npmrc`, pnpm refuses a Node older than
// `engines.node`, so build.sh stops there itself, naming both versions; a newer
// Node still only warns.
describe('release/build.sh Node version', () => {
  const running = process.version.slice(1);
  const [major = '0'] = running.split('.');

  it('fails with its own message on a Node older than .node-version', async () => {
    const pinned = `${Number(major) + 1}.0.0`;
    const { run, out } = await cliRun({ pinnedNode: pinned, pnpmRefusesNode: true });

    expect(run.status, run.stdout).toBe(1);
    expect(run.stderr).toContain('release/build.sh:');
    expect(run.stderr).toContain(running);
    expect(run.stderr).toContain(pinned);
    expect(run.stderr).not.toContain('ERR_PNPM_UNSUPPORTED_ENGINE');
    expect(await readdir(out)).toEqual([]);
  });

  it('warns and builds on a Node newer than .node-version', async () => {
    const { run } = await cliRun({ pinnedNode: '1.0.0' });

    expect(run.status, run.stderr).toBe(0);
    expect(run.stderr).toContain(`Node is v${running}; mise.toml pins 1.0.0`);
  });

  it.each([
    ['a leading v', 'v26.13.1\n'],
    ['a CRLF line ending', '26.13.1\r\n'],
    ['surrounding spaces', ' 26.13.1 \n'],
  ])('builds without a warning when the pin has %s', async (_case, pinnedNode) => {
    const { run } = await cliRun({ pinnedNode, runningNode: 'v26.13.1' });

    expect(run.status, run.stderr).toBe(0);
    expect(run.stderr).not.toContain('which CI uses');
  });

  it.each([
    ['a pre-release pin', '26.13.1-rc.2', 'v26.13.1-rc.1'],
    ['a pin with an oversized component', '9007199254740993.0.0', 'v9007199254740992.0.0'],
  ])('rejects %s before building', async (_case, pinnedNode, runningNode) => {
    const { run, out } = await cliRun({ pinnedNode, runningNode });

    expect(run.status, run.stderr).toBe(1);
    expect(run.stderr).toMatch(/\.node-version must name a .*Node version/);
    expect(await readdir(out)).toEqual([]);
  });

  it('rejects a running Node with an oversized component', async () => {
    const { run } = await cliRun({
      pinnedNode: '26.13.1',
      runningNode: 'v9007199254740992.0.0',
    });

    expect(run.status, run.stderr).toBe(1);
    expect(run.stderr).toContain('9007199254740992.0.0');
  });

  it('builds without a warning when Node differs only in build metadata', async () => {
    const { run } = await cliRun({ pinnedNode: '26.13.1', runningNode: 'v26.13.1+build.1' });

    expect(run.status, run.stderr).toBe(0);
    expect(run.stderr).not.toContain('which CI uses');
  });

  it('rejects a running pre-release with the same numbers as the pin', async () => {
    const { run } = await cliRun({ pinnedNode: '26.13.1', runningNode: 'v26.13.1-rc.1' });

    expect(run.status, run.stderr).toBe(1);
    expect(run.stderr).toContain('Node is v26.13.1-rc.1, but mise.toml pins 26.13.1');
  });
});

// ADR 0185: a person who builds needs only the pinned tools, however
// installed, and a tester who installs needs nothing. So neither script runs
// mise or reads `mise.toml`; `build.sh` reads `.node-version`, which
// `toolchain-pins.test.ts` holds equal to `mise.toml`. Comments and the
// quoted messages that tell a person what to install may name mise.
describe('release scripts without mise', () => {
  it.each(['build.sh', 'install.sh'])('%s neither runs mise nor reads mise.toml', async (name) => {
    const commands = (await readFile(join(release, name), 'utf8'))
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .map((line) => line.replace(/"(?:[^"\\]|\\.)*"/g, '""'));

    expect(commands.filter((line) => /\bmise\b/.test(line))).toEqual([]);
  });
});
