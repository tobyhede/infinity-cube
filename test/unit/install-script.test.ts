import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { commitFeed, readCurlArguments } from '../support/preview-lookup';

// Runs release/install.sh (Storage ST-129) as a person runs it, against a
// fake release on disk. Each build job in .github/workflows/release.yml
// installs its real archive; these cases reach what no build job does: a
// failing or missing tool, the GitHub API, a relative install folder, the
// PATH line and the message on replacing another build.

const script = resolve(import.meta.dirname, '../../release/install.sh');
const version = '9.9.9-test.1';
const desktopIdentifier = 'dev.infinitycube.desktop';
const targets = [
  'x86_64-unknown-linux-musl',
  'aarch64-unknown-linux-musl',
  'aarch64-apple-darwin',
  'x86_64-apple-darwin',
] as const;

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true })),
  );
});

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'infinity-cube-install-script-'));
  temporaryDirectories.push(directory);
  return directory;
}

async function executable(directory: string, name: string, body: string): Promise<void> {
  const file = join(directory, name);
  await writeFile(file, `#!/bin/sh\n${body}\n`);
  await chmod(file, 0o755);
}

// A release holding an archive for every target the script can pick, so the
// cases hold on whichever machine runs them, and the SHA256SUMS listing them.
async function fakeRelease(
  root: string,
  servedTargets: readonly string[],
  binary = `echo "infinity-cube ${version} (test)"`,
): Promise<string> {
  const served = join(root, 'served');
  await mkdir(served);
  const sums: string[] = [];
  for (const target of servedTargets) {
    const name = `infinity-cube-${version}-${target}`;
    const stage = join(root, 'stage', name);
    await mkdir(stage, { recursive: true });
    await executable(stage, 'infinity-cube', binary);
    const archive = `${name}.tar.gz`;
    const packed = spawnSync('tar', [
      '-C',
      join(root, 'stage'),
      '-czf',
      join(served, archive),
      name,
    ]);
    expect(packed.status).toBe(0);
    const bytes = await readFile(join(served, archive));
    sums.push(`${createHash('sha256').update(bytes).digest('hex')}  ${archive}`);
  }
  await writeFile(join(served, 'SHA256SUMS'), `${sums.join('\n')}\n`);
  return served;
}

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function install(
  toolDirectories: string,
  home: string,
  settings: Readonly<Record<string, string>>,
  args: readonly string[] = ['--cli'],
): Run {
  const run = spawnSync('sh', [script, ...args], {
    cwd: home,
    encoding: 'utf8',
    env: { PATH: toolDirectories, HOME: home, TMPDIR: home, ...settings },
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

const realPath = process.env['PATH'] ?? '/usr/bin:/bin';

async function fakeDesktopRelease(root: string): Promise<string> {
  const tools = join(root, 'tools');
  await mkdir(tools);
  await executable(tools, 'uname', 'case "$1" in -s) echo Darwin ;; -m) echo arm64 ;; esac');
  await executable(
    tools,
    'hdiutil',
    [
      'operation="$1"; shift',
      'case "$operation" in',
      'attach)',
      '  while [ "$#" -gt 0 ]; do',
      '    case "$1" in',
      '      -mountpoint) mount="$2"; shift 2 ;;',
      '      -*) shift ;;',
      '      *) image="$1"; shift ;;',
      '    esac',
      '  done',
      '  mkdir -p "$mount/InfinityCube.app"',
      '  cp "$image" "$mount/InfinityCube.app/fixture" ;;',
      'detach) rm -r "$1" ;;',
      'esac',
    ].join('\n'),
  );
  await executable(
    tools,
    'mkdir',
    'for arg; do case "$arg" in /Applications|/Applications/*) exit 88 ;; esac; done; exec /bin/mkdir "$@"',
  );
  await executable(tools, 'sw_vers', 'echo "${TEST_MACOS_VERSION:-15.2}"');
  await executable(tools, 'plutil', 'echo 15.2');
  await executable(tools, 'ditto', 'cp -R "$1" "$2"');
  await executable(tools, 'codesign', 'test -f "$4/fixture"');
  const archive = `InfinityCube-${version}-aarch64-apple-darwin.dmg`;
  const image = 'fake disk image';
  await writeFile(join(root, archive), image);
  await writeFile(
    join(root, 'SHA256SUMS'),
    `${createHash('sha256').update(image).digest('hex')}  ${archive}\n`,
  );
  return `${tools}${delimiter}${realPath}`;
}

// The case pattern for the installer's desktop preview lookup.
const previewFeedUrl = 'https://github.com/*/commits/desktop-preview.atom';

// The opening of a curl stand-in for the desktop preview lookup. Its VERSION
// arm prints the HTTP status, as curl -w does.
function previewCurl(downloads: string): readonly string[] {
  return [
    readCurlArguments,
    'case "$url" in',
    `${downloads}*/VERSION) if cp "$HOME/\${url#${downloads}}" "$out" 2>/dev/null; then echo 200; else echo 404; fi ;;`,
  ];
}

// A main preview release under tag, as publish-main-preview.sh leaves it.
async function previewRelease(root: string, tag: string, image: string): Promise<void> {
  const archive = `InfinityCube-${version}-aarch64-apple-darwin.dmg`;
  const release = join(root, tag);
  await mkdir(release);
  await writeFile(join(release, 'VERSION'), version);
  await writeFile(join(release, archive), image);
  await writeFile(
    join(release, 'SHA256SUMS'),
    `${createHash('sha256').update(image).digest('hex')}  ${archive}\n`,
  );
}

// The app goes in root/Applications in place of /Applications, and HOME is
// root/home, so a copy an earlier installer left in ~/Applications is apart.
function installDesktop(
  toolPath: string,
  root: string,
  settings: Readonly<Record<string, string>> = {},
): Run {
  return install(
    toolPath,
    root,
    {
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_DOWNLOAD_URL: `file://${root}`,
      INFINITY_CUBE_APP_DIR: join(root, 'Applications'),
      HOME: join(root, 'home'),
      ...settings,
    },
    [],
  );
}

async function existingDesktopApp(root: string, identifier: string): Promise<string> {
  const app = join(root, 'Applications', 'InfinityCube.app');
  await mkdir(join(app, 'Contents'), { recursive: true });
  await writeFile(
    join(app, 'Contents', 'Info.plist'),
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
  <dict><key>CFBundleIdentifier</key><string>${identifier}</string></dict>
</plist>
`,
  );
  return app;
}

async function infoPlist(app: string): Promise<string> {
  return readFile(join(app, 'Contents', 'Info.plist'), 'utf8');
}

describe('release/install.sh', () => {
  it('preserves the existing app on macOS below the incoming bundle minimum', async () => {
    const root = await temporaryDirectory();
    const tools = await fakeDesktopRelease(root);
    const app = await existingDesktopApp(root, desktopIdentifier);

    const result = installDesktop(tools, root, { TEST_MACOS_VERSION: '15.1.9' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('requires macOS 15.2');
    expect(existsSync(join(app, 'Contents', 'Info.plist'))).toBe(true);
  });

  it('offers the CLI on Linux when invoked without arguments', async () => {
    const root = await temporaryDirectory();
    const tools = join(root, 'tools');
    await mkdir(tools);
    await executable(tools, 'uname', 'case "$1" in -s) echo Linux ;; -m) echo x86_64 ;; esac');

    const result = install(`${tools}${delimiter}${realPath}`, root, {}, []);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('requires a Mac with Apple silicon');
    expect(result.stderr).toContain('sh -s -- --cli');
    expect(await readdir(root)).toEqual(['tools']);
  });

  it('installs the checked desktop bundle into Applications and tells the user to open it', async () => {
    const root = await temporaryDirectory();
    const toolPath = await fakeDesktopRelease(root);

    const result = installDesktop(toolPath, root);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Open InfinityCube from ${join(root, 'Applications')}.`);
    const applications = join(root, 'Applications');
    expect(await readdir(applications)).toEqual(['InfinityCube.app']);
    expect(await readFile(join(applications, 'InfinityCube.app', 'fixture'), 'utf8')).toBe(
      'fake disk image',
    );
  });

  it.each(['unset', 'empty'])('finishes the desktop install with HOME %s', async (state) => {
    const root = await temporaryDirectory();
    const tools = await fakeDesktopRelease(root);
    // Refuse any legacy check under /Applications before the shell can touch it.
    const wrapper = [
      state === 'unset' ? 'unset HOME' : 'HOME=""',
      'guard() { for arg; do case "$arg" in /Applications/*) exit 88 ;; esac; done; command [ "$@"; }',
      "alias '['='guard'",
      'installer=$1; shift; . "$installer"',
    ].join('\n');
    const result = spawnSync('sh', ['-c', wrapper, 'sh', script], {
      cwd: root,
      encoding: 'utf8',
      env: {
        PATH: tools,
        TMPDIR: root,
        INFINITY_CUBE_VERSION: version,
        INFINITY_CUBE_DOWNLOAD_URL: `file://${root}`,
        INFINITY_CUBE_APP_DIR: root,
      },
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Open InfinityCube from ${root}.`);
    expect(await readFile(join(root, 'InfinityCube.app', 'fixture'), 'utf8')).toBe(
      'fake disk image',
    );
  });

  it('names the absolute folder for a relative desktop destination', async () => {
    const root = await temporaryDirectory();
    const tools = await fakeDesktopRelease(root);
    const result = installDesktop(tools, root, { INFINITY_CUBE_APP_DIR: 'Apps' });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `Open InfinityCube from ${join(await realpath(root), 'Apps')}.`,
    );
  });

  it.runIf(process.platform === 'darwin')(
    'asks the owner to upgrade a bundle owned by another account',
    async () => {
      const root = await temporaryDirectory();
      const tools = await fakeDesktopRelease(root);
      const app = await existingDesktopApp(root, desktopIdentifier);
      await executable(
        join(root, 'tools'),
        'id',
        'case "$1" in -u) echo 65534 ;; *) exec /usr/bin/id "$@" ;; esac',
      );

      const result = installDesktop(tools, root);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`cannot remove the previous app at ${app}. Ask the owner`);
      expect(await readdir(app)).toEqual(['Contents']);
      await expect(infoPlist(app)).resolves.toContain(`<string>${desktopIdentifier}</string>`);
      expect(await readdir(join(root, 'Applications'))).toEqual(['InfinityCube.app']);
    },
  );

  it.runIf(process.platform === 'darwin' && process.getuid?.() !== 0)(
    'preserves an app with a directory it cannot clean up',
    async () => {
      const root = await temporaryDirectory();
      const tools = await fakeDesktopRelease(root);
      const app = await existingDesktopApp(root, desktopIdentifier);
      const contents = join(app, 'Contents');
      await chmod(contents, 0o555);
      try {
        const result = installDesktop(tools, root);
        expect(result.stderr).toContain(
          `cannot remove the previous app at ${contents}. Ask the owner`,
        );
        expect(result.status).toBe(1);
        expect(await readdir(app)).toEqual(['Contents']);
        await expect(infoPlist(app)).resolves.toContain(`<string>${desktopIdentifier}</string>`);
        expect(await readdir(join(root, 'Applications'))).toEqual(['InfinityCube.app']);
      } finally {
        // A regression can move the read-only fixture into the staging folder.
        for (const dir of [
          contents,
          join(root, 'Applications/.infinity-cube-install/previous.app/Contents'),
        ]) {
          if (existsSync(dir)) await chmod(dir, 0o755);
        }
      }
    },
  );

  it.runIf(process.platform === 'darwin')(
    'keeps the existing bundle when it contains a locked file',
    async () => {
      const root = await temporaryDirectory();
      const tools = await fakeDesktopRelease(root);
      const app = await existingDesktopApp(root, desktopIdentifier);
      const plist = 'Contents/Info.plist';
      const locked = join(app, plist);
      expect(spawnSync('chflags', ['uchg', locked]).status).toBe(0);
      try {
        const result = installDesktop(tools, root);
        expect(result.stderr).toContain(
          `cannot remove the previous app at ${locked}. Ask the owner`,
        );
        expect(result.status).toBe(1);
        expect(await readdir(join(root, 'Applications'))).toEqual(['InfinityCube.app']);
        await expect(infoPlist(app)).resolves.toContain(`<string>${desktopIdentifier}</string>`);
      } finally {
        for (const file of [
          locked,
          join(root, 'Applications/.infinity-cube-install/previous.app', plist),
        ]) {
          if (existsSync(file)) expect(spawnSync('chflags', ['nouchg', file]).status).toBe(0);
        }
      }
    },
  );

  it.each([{}, { INFINITY_CUBE_APP_DIR: '' }])(
    'defaults to ~/Applications with settings %j',
    async (settings) => {
      const root = await temporaryDirectory();
      const tools = await fakeDesktopRelease(root);
      const result = install(
        tools,
        root,
        {
          INFINITY_CUBE_VERSION: version,
          INFINITY_CUBE_DOWNLOAD_URL: `file://${root}`,
          ...settings,
        },
        [],
      );
      expect(result.status).toBe(0);
      expect(
        await readFile(join(root, 'Applications', 'InfinityCube.app', 'fixture'), 'utf8'),
      ).toBe('fake disk image');
    },
  );

  it.skipIf(process.getuid?.() === 0)(
    'names INFINITY_CUBE_APP_DIR when it cannot write to the Applications folder',
    async () => {
      const root = await temporaryDirectory();
      const toolPath = await fakeDesktopRelease(root);
      const applications = join(root, 'Applications');
      await mkdir(applications, { mode: 0o555 });

      const result = installDesktop(toolPath, root);

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`cannot write to ${applications}`);
      expect(result.stderr).toContain('INFINITY_CUBE_APP_DIR');
      expect(await readdir(applications)).toEqual([]);
    },
  );

  it.runIf(process.platform === 'darwin')(
    'refuses a running destination through a symlink and upgrades another copy while it runs',
    async () => {
      const root = await temporaryDirectory();
      const tools = await fakeDesktopRelease(root);
      const home = join(root, 'home');
      const app = await existingDesktopApp(home, desktopIdentifier);
      const macos = join(app, 'Contents', 'MacOS');
      await mkdir(macos);
      const binary = join(macos, 'InfinityCube');
      await copyFile('/bin/sleep', binary);
      const applicationsLink = join(root, 'My Applications');
      await symlink(join(home, 'Applications'), applicationsLink);
      await existingDesktopApp(root, desktopIdentifier);
      const running = spawn(binary, ['60']);
      await once(running, 'spawn');
      try {
        const refused = installDesktop(tools, root, { INFINITY_CUBE_APP_DIR: applicationsLink });
        expect(refused.status).toBe(1);
        expect(refused.stderr).toContain('Quit InfinityCube and rerun');
        expect(await infoPlist(app)).toContain(desktopIdentifier);
        expect(await readdir(applicationsLink)).toEqual(['InfinityCube.app']);

        const installed = installDesktop(tools, root);
        expect(installed.status).toBe(0);
        expect(await infoPlist(app)).toContain(desktopIdentifier);
        expect(
          await readFile(join(root, 'Applications', 'InfinityCube.app', 'fixture'), 'utf8'),
        ).toBe('fake disk image');
      } finally {
        const exited = once(running, 'exit');
        running.kill();
        await exited;
      }
    },
  );

  it.runIf(process.platform === 'darwin')(
    'leaves another app in ~/Applications in place',
    async () => {
      const root = await temporaryDirectory();
      const toolPath = await fakeDesktopRelease(root);
      const other = await existingDesktopApp(join(root, 'home'), 'dev.example.other');

      const result = installDesktop(toolPath, root);

      expect(result.status).toBe(0);
      expect(await readdir(join(root, 'home', 'Applications'))).toEqual(['InfinityCube.app']);
      await expect(infoPlist(other)).resolves.toContain('<string>dev.example.other</string>');
    },
  );

  it('explains how to recover a previous app left in the desktop staging folder', async () => {
    const root = await temporaryDirectory();
    const toolPath = await fakeDesktopRelease(root);
    const staging = join(root, 'Applications', '.infinity-cube-install');
    const previous = join(staging, 'previous.app');
    await mkdir(previous, { recursive: true });

    const result = installDesktop(toolPath, root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(previous);
    expect(result.stderr).toContain('move');
    expect(await readdir(staging)).toEqual(['previous.app']);
  });

  it.runIf(process.platform === 'darwin')(
    'replaces an existing app with the desktop bundle identifier',
    async () => {
      const root = await temporaryDirectory();
      const toolPath = await fakeDesktopRelease(root);
      const path = resolve(import.meta.dirname, '../../packages/desktop/src-tauri/tauri.conf.json');
      const configuration = z
        .object({ identifier: z.string() })
        .parse(JSON.parse(await readFile(path, 'utf8')));
      const app = await existingDesktopApp(root, configuration.identifier);

      const result = installDesktop(toolPath, root);

      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      expect(await readdir(join(root, 'Applications'))).toEqual(['InfinityCube.app']);
      expect(await readdir(app)).toEqual(['fixture']);
    },
  );

  it.runIf(process.platform === 'darwin')('leaves an unrelated app in place', async () => {
    const root = await temporaryDirectory();
    const toolPath = await fakeDesktopRelease(root);
    const app = await existingDesktopApp(root, 'dev.example.other');

    const result = installDesktop(toolPath, root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('belongs to another app');
    expect(await readdir(join(root, 'Applications'))).toEqual(['InfinityCube.app']);
    expect(await readFile(join(app, 'Contents', 'Info.plist'), 'utf8')).toContain(
      'dev.example.other',
    );
  });

  it('leaves an app with no bundle identifier in place', async () => {
    const root = await temporaryDirectory();
    const toolPath = await fakeDesktopRelease(root);
    const app = join(root, 'Applications', 'InfinityCube.app');
    await mkdir(app, { recursive: true });
    await writeFile(join(app, 'existing'), 'an app without an Info.plist');

    const result = installDesktop(toolPath, root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('already exists');
    expect(await readdir(join(root, 'Applications'))).toEqual(['InfinityCube.app']);
    expect(await readFile(join(app, 'existing'), 'utf8')).toBe('an app without an Info.plist');
  });

  it('keeps the selected release and settings in the CLI hint', async () => {
    const root = await temporaryDirectory();
    const tools = join(root, 'tools');
    await mkdir(tools);
    await executable(tools, 'uname', 'case "$1" in -s) echo Linux ;; -m) echo x86_64 ;; esac');
    const toolPath = `${tools}${delimiter}${realPath}`;
    const downloadUrl = "file:///tmp/Alice's previews";
    const result = install(
      toolPath,
      root,
      {
        INFINITY_CUBE_VERSION: version,
        INFINITY_CUBE_REPO: 'example/infinity-cube',
        INFINITY_CUBE_DOWNLOAD_URL: downloadUrl,
      },
      [],
    );

    const command = result.stderr.split('\n').find((line) => line.trimStart().startsWith('curl '));
    if (!command) throw new Error('The fallback did not give a curl command');
    await executable(
      tools,
      'curl',
      `echo 'printf "%s\\n" "$INFINITY_CUBE_VERSION" "$INFINITY_CUBE_REPO" "$INFINITY_CUBE_DOWNLOAD_URL" "$1"'`,
    );
    const retry = spawnSync('sh', ['-c', command], {
      cwd: root,
      encoding: 'utf8',
      env: { PATH: toolPath, HOME: root },
    });
    expect(retry.status).toBe(0);
    expect(retry.stdout.trimEnd().split('\n')).toEqual([
      version,
      'example/infinity-cube',
      downloadUrl,
      '--cli',
    ]);
  });

  it('leaves no staged copy in the install folder when installing fails after copying', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets);
    const tools = join(root, 'tools');
    await mkdir(tools);
    await executable(tools, 'chmod', 'exit 1');
    const installDir = join(root, 'bin');

    const run = install(`${tools}:${realPath}`, root, {
      INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_INSTALL_DIR: installDir,
    });

    expect(run.status).not.toBe(0);
    expect(await readdir(installDir)).toEqual([]);
  });

  it.each([200, 404])(
    'installs the desktop preview when the main lookup returns %i',
    async (status) => {
      const root = await temporaryDirectory();
      const path = await fakeDesktopRelease(root);
      const downloads = 'https://github.com/owner/repo/releases/download/';
      await executable(
        join(root, 'tools'),
        'curl',
        [
          ...previewCurl(downloads),
          `${previewFeedUrl}) cat "$HOME/selected" > "$out"; echo ${status} ;;`,
          // Shared addresses use up the API's anonymous limit, so finding a
          // main preview must not depend on it.
          status === 200
            ? 'https://api.github.com/*) echo "asked the API" >&2; echo 403 ;;'
            : `https://api.github.com/repos/owner/repo/releases*) echo '[{"tag_name":"v${version}"}]' > "$out" ;;`,
          `${downloads}*) cp "$HOME/\${url#${downloads}}" "$out" ;;`,
          '*) exit 22 ;;',
          'esac',
        ].join('\n'),
      );
      // macOS 14 and earlier ship no jq, so the lookup must not need one.
      await executable(join(root, 'tools'), 'jq', 'echo "jq: command not found" >&2; exit 127');

      // Both main disk images use the same Cargo version and filename.
      const sources = status === 200 ? ['a'.repeat(40), 'b'.repeat(40)] : ['a'.repeat(40)];
      for (const source of sources) {
        const tag =
          status === 200 ? `main-preview-2026-12-04-${source.slice(0, 8)}` : `v${version}`;
        const image = `image from ${source}`;
        await previewRelease(root, tag, image);
        await writeFile(join(root, 'selected'), commitFeed(source));
        const destination = join(root, `Applications-${source}`);
        const run = install(
          path,
          root,
          { INFINITY_CUBE_REPO: 'owner/repo', INFINITY_CUBE_APP_DIR: destination },
          [],
        );
        expect(run.stderr).toBe('');
        expect(run.status).toBe(0);
        expect(run.stdout).toContain(status === 200 ? source : `tagged release v${version}`);
        if (status === 200) {
          expect(run.stdout).toContain(
            `Installing InfinityCube preview 2026-12-04 (${source.slice(0, 8)}) for Apple silicon`,
          );
          expect(run.stdout).toMatch(/does not check for updates/i);
          expect(run.stdout).toContain('INFINITY_CUBE_VERSION');
        }
        expect(await readFile(join(destination, 'InfinityCube.app/fixture'), 'utf8')).toBe(image);
      }
    },
  );

  it('names the dated tag when its release is missing', async () => {
    const root = await temporaryDirectory();
    const path = await fakeDesktopRelease(root);
    const downloads = 'https://github.com/owner/repo/releases/download/';
    await executable(
      join(root, 'tools'),
      'curl',
      [
        ...previewCurl(downloads),
        `${previewFeedUrl}) cat "$HOME/selected" > "$out"; echo 200 ;;`,
        '*) exit 22 ;;',
        'esac',
      ].join('\n'),
    );
    await writeFile(join(root, 'selected'), commitFeed('a'.repeat(40)));
    const run = install(path, root, { INFINITY_CUBE_REPO: 'owner/repo' }, []);
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain(
      'could not read the version for main-preview-2026-12-04-aaaaaaaa (HTTP 404)',
    );
    expect(existsSync(join(root, 'Applications', 'InfinityCube.app'))).toBe(false);
  });

  const sha = 'a'.repeat(40);
  it.each([
    {
      name: 'HTTP 429 with a page',
      status: 429,
      body: '<html><head>\n<title>Too many requests</title></head><body>Slow down</body></html>',
      headers: 'HTTP/2 429\nretry-after: 60',
      error: '(HTTP 429: Too many requests; retry after 60 seconds); set INFINITY_CUBE_VERSION',
    },
    {
      name: 'HTTP 403 with a page that has no title',
      status: 403,
      body: '<html><body>\n<h1>Access denied</h1>\n<p>Slow <b>down</b></p></body></html>',
      error: '(HTTP 403: Access denied Slow down); set INFINITY_CUBE_VERSION',
    },
    {
      name: 'HTTP 429 with a date to retry after',
      status: 429,
      body: '',
      headers: 'HTTP/1.1 429\r\nRetry-After: Mon, 21 Dec 2026 11:00:00 GMT\r\n',
      error: '(HTTP 429; retry after Mon, 21 Dec 2026 11:00:00 GMT); set INFINITY_CUBE_VERSION',
    },
    {
      name: 'HTTP 403 with an exhausted rate limit',
      status: 403,
      body: '',
      headers: 'HTTP/2 403\r\nx-ratelimit-remaining: 0\r\nx-ratelimit-reset: 1797850800\r\n',
      error: '(HTTP 403; the limit resets at 2026-12-21T11:00:00Z); set INFINITY_CUBE_VERSION',
    },
    {
      name: 'HTTP 403 with an exhausted rate limit and no reset time',
      status: 403,
      body: '',
      headers: 'HTTP/2 403\r\nx-ratelimit-remaining: 0\r\n',
      error: '(HTTP 403); set INFINITY_CUBE_VERSION',
    },
    {
      name: 'HTTP 403 with rate limit to spare',
      status: 403,
      body: '',
      headers: 'HTTP/2 403\r\nx-ratelimit-remaining: 12\r\nx-ratelimit-reset: 1797850800\r\n',
      error: '(HTTP 403); set INFINITY_CUBE_VERSION',
    },
    {
      name: 'HTTP 429 with both a wait and an exhausted rate limit',
      status: 429,
      body: '',
      headers:
        'HTTP/2 429\r\nretry-after: 60\r\nx-ratelimit-remaining: 0\r\nx-ratelimit-reset: 1797850800\r\n',
      error: '(HTTP 429; retry after 60 seconds); set INFINITY_CUBE_VERSION',
    },
    {
      name: 'HTTP 403 with a plain message',
      status: 403,
      body: 'Access is\nrestricted',
      error: '(HTTP 403: Access is restricted); set INFINITY_CUBE_VERSION',
    },
    {
      name: 'HTTP 500 with no explanation',
      status: 500,
      body: '',
      error: '(HTTP 500); set INFINITY_CUBE_VERSION',
    },
    { name: 'a short sha', body: commitFeed('short'), error: 'invalid desktop preview commit' },
    {
      name: 'a seven-character sha',
      body: commitFeed('a'.repeat(7)),
      error: 'invalid desktop preview commit',
    },
    {
      name: 'a feed with no commits',
      body: '<feed></feed>',
      error: 'invalid desktop preview commit',
    },
    {
      name: 'a date without Z',
      body: commitFeed(sha, '2026-12-04T06:00:00+00:00'),
      error: 'invalid desktop preview date',
    },
    { name: 'a bad version', buildVersion: '../bad', error: 'invalid desktop preview version' },
    { name: 'no version', buildVersion: '', error: 'could not read the version' },
    {
      name: 'HTTP 500 for the version',
      probe: 500,
      error: 'could not read the version for main-preview-2026-12-04-aaaaaaaa (HTTP 500)',
    },
  ])(
    'leaves the desktop app alone after $name',
    async ({
      status = 200,
      body = commitFeed(sha),
      headers = '',
      probe = 200,
      buildVersion = version,
      error,
    }) => {
      const root = await temporaryDirectory();
      const path = await fakeDesktopRelease(root);
      await executable(
        join(root, 'tools'),
        'curl',
        [
          readCurlArguments,
          'case "$url" in',
          `${previewFeedUrl}) echo '${headers}' > "$headers"; printf '%s' '${body}' > "$out"; echo ${status} ;;`,
          `*/VERSION) test -n '${buildVersion}' || exit 22; echo '${buildVersion}' > "$out"; echo ${probe} ;;`,
          '*) exit 22 ;;',
          'esac',
        ].join('\n'),
      );
      const run = install(path, root, {}, []);
      expect(run.status).not.toBe(0);
      expect(run.stderr).toContain(error);
      expect(existsSync(join(root, 'Applications', 'InfinityCube.app'))).toBe(false);
    },
  );

  it('finds a published version buried beneath main previews without walking their pages', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets);
    const tools = join(root, 'tools');
    await mkdir(tools);
    await executable(
      tools,
      'curl',
      [
        readCurlArguments,
        'case "$url" in',
        '*"page=2"*) exit 22 ;;',
        `*/releases\\?*) echo '[{"tag_name":"main-preview-aaa"}]' > "$out" ;;`,
        `*/git/matching-refs/tags/v*) echo '[{"ref":"refs/tags/v${version}"},{"ref":"refs/tags/v99"},{"ref":"refs/tags/v1"}]' > "$out" ;;`,
        `*/releases/tags/v${version}) echo '{"published_at":"2026-10-01T00:00:00Z","prerelease":true}' > "$out"; echo 200 ;;`,
        `*/releases/tags/v1) echo '{"published_at":"2026-09-01T00:00:00Z"}' > "$out"; echo 200 ;;`,
        '*/releases/tags/v99) echo 404 ;;',
        `https://github.com/owner/repo/releases/download/v${version}/*) cp "${served}/\${url##*/}" "$out" ;;`,
        '*) exit 22 ;;',
        'esac',
      ].join('\n'),
    );
    const run = install(`${tools}:${realPath}`, root, {
      INFINITY_CUBE_REPO: 'owner/repo',
      INFINITY_CUBE_INSTALL_DIR: join(root, 'bin'),
    });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(`Installed infinity-cube ${version}`);
  });

  it('installs the newest release the GitHub API lists on one line', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets);
    const tools = join(root, 'tools');
    await mkdir(tools);
    // GitHub's answer need not be pretty-printed; this one is a single line.
    await executable(
      tools,
      'curl',
      [
        readCurlArguments,
        'case "$url" in',
        `https://api.github.com/repos/owner/repo/releases*) printf '%s' '[{"url":"https://api.github.com/x","tag_name":"v${version}","draft":false,"prerelease":true}]' > "$out" ;;`,
        `https://github.com/owner/repo/releases/download/v${version}/*) cp "${served}/\${url##*/}" "$out" ;;`,
        '*) exit 22 ;;',
        'esac',
      ].join('\n'),
    );
    const installDir = join(root, 'bin');

    const run = install(`${tools}:${realPath}`, root, {
      INFINITY_CUBE_REPO: 'owner/repo',
      INFINITY_CUBE_INSTALL_DIR: installDir,
    });

    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(`Installed infinity-cube ${version} (test)`);
  });

  it('skips a release whose tag is not a version', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets);
    const tools = join(root, 'tools');
    await mkdir(tools);
    await executable(
      tools,
      'curl',
      [
        readCurlArguments,
        'case "$url" in',
        `https://api.github.com/repos/owner/repo/releases*) printf '%s' '[{"tag_name":"nightly","prerelease":true},{"tag_name":"v${version}","prerelease":true}]' > "$out" ;;`,
        `https://github.com/owner/repo/releases/download/v${version}/*) cp "${served}/\${url##*/}" "$out" ;;`,
        '*) exit 22 ;;',
        'esac',
      ].join('\n'),
    );
    const installDir = join(root, 'bin');

    const run = install(`${tools}:${realPath}`, root, {
      INFINITY_CUBE_REPO: 'owner/repo',
      INFINITY_CUBE_INSTALL_DIR: installDir,
    });

    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(`Installed infinity-cube ${version} (test)`);
  });

  it('names INFINITY_CUBE_VERSION when the GitHub API refuses to list the releases', async () => {
    const root = await temporaryDirectory();
    const tools = join(root, 'tools');
    await mkdir(tools);
    // curl -f exits 22 on the 403 an exhausted unauthenticated limit answers.
    await executable(tools, 'curl', 'exit 22');

    const run = install(`${tools}:${realPath}`, root, {
      INFINITY_CUBE_REPO: 'owner/repo',
      INFINITY_CUBE_INSTALL_DIR: join(root, 'bin'),
    });

    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('INFINITY_CUBE_VERSION');
    expect(run.stderr).toContain('60');
  });

  it('says the release may have no build for this platform when its archive is missing', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, []);

    const run = install(realPath, root, {
      INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_INSTALL_DIR: join(root, 'bin'),
    });

    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(new RegExp(`may have no build for (${targets.join('|')})$`, 'm'));
  });

  it('refuses to replace a working install with a binary that does not run here', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets, 'exit 1');
    const installDir = join(root, 'bin');
    await mkdir(installDir);
    await executable(installDir, 'infinity-cube', 'echo "infinity-cube 0.0.1 (working)"');
    const working = await readFile(join(installDir, 'infinity-cube'), 'utf8');

    const run = install(realPath, root, {
      INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_INSTALL_DIR: installDir,
    });

    expect(run.status).not.toBe(0);
    expect(await readdir(installDir)).toEqual(['infinity-cube']);
    expect(await readFile(join(installDir, 'infinity-cube'), 'utf8')).toBe(working);
  });

  it('refuses a directory where the binary would go, and puts nothing inside it', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets);
    const installDir = join(root, 'bin');
    await mkdir(join(installDir, 'infinity-cube'), { recursive: true });

    const run = install(realPath, root, {
      INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_INSTALL_DIR: installDir,
    });

    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/is a directory/);
    expect(await readdir(installDir)).toEqual(['infinity-cube']);
    expect(await readdir(join(installDir, 'infinity-cube'))).toEqual([]);
  });

  it('installs to, and names, the absolute folder a relative INFINITY_CUBE_INSTALL_DIR means', async () => {
    const directory = await temporaryDirectory();
    const home = join(directory, 'home');
    const root = join(directory, 'home-link');
    await mkdir(home);
    await symlink(home, root);
    const served = await fakeRelease(root, targets);

    const run = install(realPath, root, {
      INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_INSTALL_DIR: 'bin',
    });

    expect(run.status).toBe(0);
    const installDir = join(await realpath(home), 'bin');
    expect(await readdir(installDir)).toEqual(['infinity-cube']);
    expect(run.stdout).toContain(`to ${join(installDir, 'infinity-cube')}\n`);
    expect(run.stdout).toContain(`export PATH="${installDir}:$PATH"`);
  });

  it('prints the line that adds the install folder to PATH when PATH lacks it', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets);
    const installDir = join(root, 'bin');

    const run = install(realPath, root, {
      INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_INSTALL_DIR: installDir,
    });

    expect(run.status).toBe(0);
    expect(run.stdout).toContain(`export PATH="${installDir}:$PATH"`);
    expect(
      install(`${installDir}${delimiter}${realPath}`, root, {
        INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
        INFINITY_CUBE_VERSION: version,
        INFINITY_CUBE_INSTALL_DIR: installDir,
      }).stdout,
    ).not.toContain('export PATH=');
  });

  it('says a directory the replaced build wrote is read with that build', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets);
    const installDir = join(root, 'bin');
    await mkdir(installDir);
    await executable(installDir, 'infinity-cube', 'echo "infinity-cube 0.0.1 (old)"');
    const settings = {
      INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_INSTALL_DIR: installDir,
    };

    const upgrade = install(realPath, root, settings);

    expect(upgrade.status).toBe(0);
    expect(upgrade.stdout).toContain('This replaced infinity-cube 0.0.1 (old).');
    expect(upgrade.stdout).toContain('read that directory');
    expect(install(realPath, root, settings).stdout).not.toContain('This replaced');
  });

  it('stops, naming curl, and installs nothing when curl is not on PATH', async () => {
    const root = await temporaryDirectory();
    const served = await fakeRelease(root, targets);
    // Every tool the script uses, wget included, except curl.
    const tools = join(root, 'tools');
    await mkdir(tools);
    const needed = [
      'sh',
      'uname',
      'tar',
      'gzip',
      'mktemp',
      'sha256sum',
      'shasum',
      'awk',
      'sed',
      'grep',
      'head',
      'cut',
      'cp',
      'chmod',
      'mv',
      'mkdir',
      'rm',
      'cat',
      'wget',
    ];
    for (const tool of needed) {
      const found = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' });
      if (found.status === 0) {
        await symlink(found.stdout.trim(), join(tools, tool));
      }
    }
    const installDir = join(root, 'bin');

    const run = install(tools, root, {
      INFINITY_CUBE_DOWNLOAD_URL: `file://${served}`,
      INFINITY_CUBE_VERSION: version,
      INFINITY_CUBE_INSTALL_DIR: installDir,
    });

    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/needs curl/);
    expect(await readdir(root)).not.toContain('bin');
  });
});
