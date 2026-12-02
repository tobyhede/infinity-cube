import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { jobsOf } from '../support/workflow-jobs';

const workflow = new URL('../../.github/workflows/release.yml', import.meta.url);
const source = 'a'.repeat(40);
const previous = 'b'.repeat(40);
const newer = 'c'.repeat(40);

it.each([
  ['a cached installer', 'echo "Installed tagged preview"', source],
  ['a rate-limited lookup', 'echo "HTTP 403" >&2; exit 1', source],
  ['a stale preview reference', `echo "Desktop preview from main commit ${previous}"`, source],
  ['a superseding publication', '', newer],
])('verifies the public preview after %s', async (_case, firstInstall, selected) => {
  const root = await mkdtemp(join(tmpdir(), 'verify-main-preview-'));
  try {
    const job = jobsOf(await readFile(workflow, 'utf8')).find(
      ({ job }) => job === 'verify-main-preview',
    );
    const script = job?.text.split('        run: |\n')[1];
    if (!script) throw new Error('public install step is missing');
    const command = (name: string, body: string) =>
      writeFile(join(root, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    await command(
      'curl',
      `if [ -n '${firstInstall}' ] && [ ! -e attempted ]; then
  touch attempted
  printf '%s\\n' '${firstInstall}'
else
  cat <<'INSTALL'
echo "Desktop preview from main commit ${selected}"
mkdir -p "$INFINITY_CUBE_APP_DIR/InfinityCube.app/Contents/MacOS"
echo "${selected}" > "$INFINITY_CUBE_APP_DIR/InfinityCube.app/Contents/MacOS/fixture"
INSTALL
fi`,
    );
    await command('sleep', 'exit 0');
    await command('codesign', 'exit 0');
    await command(
      'gh',
      `case "$2" in
  repos/test/repo/compare/${source}...${source}) echo identical ;;
  repos/test/repo/compare/${source}...${previous}) echo behind ;;
  repos/test/repo/compare/${source}...${newer}) echo ahead ;;
  *) exit 1 ;;
esac`,
    );
    const summary = join(root, 'summary');
    const metadataFixture = 'function /usr/libexec/PlistBuddy { echo fixture; }';
    const run = spawnSync('bash', ['-e', '-c', `${metadataFixture}\n${script}`], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${root}:${process.env['PATH']}`,
        GITHUB_REPOSITORY: 'test/repo',
        GITHUB_STEP_SUMMARY: summary,
        RUNNER_TEMP: root,
        SOURCE: source,
      },
    });
    expect(run.status, run.stderr).toBe(0);
    const report = await readFile(summary, 'utf8');
    expect(report).toContain(selected);
    if (selected !== source) {
      expect(report).toContain(source);
      expect(report).toMatch(/superseded/i);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
