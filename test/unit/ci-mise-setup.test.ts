import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { jobsOf } from '../support/workflow-jobs';

/*
 * How the workflows get Node and pnpm (ADR 0185): `jdx/mise-action`, reading
 * `mise.toml` and `mise.lock`, in every job but the two Playwright container
 * jobs, which keep `actions/setup-node` and `pnpm/action-setup` as ADR 0071
 * decides (`ci-container-image-pin.test.ts` holds those two). The release jobs
 * turn mise's cache off, as `mise-action`'s README advises for jobs that
 * publish artifacts.
 *
 * The files are scanned rather than parsed, as `test/support/workflow-jobs.ts`
 * says why.
 */

const workflowsDirectory = new URL('../../.github/workflows/', import.meta.url);
const workflows = readdirSync(workflowsDirectory)
  .filter((name) => name.endsWith('.yml'))
  .map((name) => ({ name, text: readFileSync(new URL(name, workflowsDirectory), 'utf8') }));
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const allJobs = workflows.flatMap(({ name, text }) =>
  jobsOf(text).map((entry) => ({ workflow: name, ...entry })),
);

/** Each `jdx/mise-action` step's lines, up to the next step, with its workflow. */
const miseActionSteps = workflows.flatMap(({ name, text }) =>
  text
    .split('- uses: jdx/mise-action@')
    .slice(1)
    .map((step) => ({ name, inputs: step.slice(0, step.indexOf('\n      - ') + 1) })),
);

const CONTAINER_JOBS = ['ci.yml e2e', 'ci.yml ladle-mount'];

describe('workflow setup', () => {
  it('finds the jobs it judges', () => {
    const names = allJobs.map(({ workflow, job }) => `${workflow} ${job}`);
    expect(names).toEqual(
      expect.arrayContaining([
        ...CONTAINER_JOBS,
        'ci.yml static-checks',
        'ci.yml rust',
        'release.yml build',
        'release.yml desktop',
      ]),
    );
  });

  it('install Node and pnpm through mise outside the Playwright container jobs', () => {
    for (const { workflow, job, text } of allJobs) {
      if (CONTAINER_JOBS.includes(`${workflow} ${job}`)) continue;
      expect(text, `${workflow} ${job}`).not.toMatch(
        /uses: (actions\/setup-node|pnpm\/action-setup)@/,
      );
      const commands = text
        .split('\n')
        .filter((line) => !/^\s*#/.test(line))
        .join('\n');
      if (/\bpnpm |\bmise run /.test(commands)) {
        expect(text, `${workflow} ${job} runs pnpm or mise without mise-action`).toContain(
          'uses: jdx/mise-action@',
        );
      }
    }
  });

  it('pin mise-action, and the mise it installs, exactly', () => {
    const uses = workflows.flatMap(({ text }) => text.match(/uses: jdx\/mise-action@.*/g) ?? []);
    expect(uses.length).toBeGreaterThan(0);
    for (const use of uses) expect(use).toMatch(/@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    for (const { name, text } of workflows) {
      if (!text.includes('jdx/mise-action@')) continue;
      expect(text, `${name} pins the mise it installs`).toMatch(
        /\n {2}MISE_VERSION: \d{4}\.\d+\.\d+\n/,
      );
    }
    // Without `version`, mise-action installs the newest mise a day old.
    for (const { name, inputs } of miseActionSteps) {
      expect(inputs, `${name} installs MISE_VERSION`).toMatch(
        /\n {10}version: \$\{\{ env\.MISE_VERSION \}\}\n/,
      );
    }
  });

  it('turn mise-action’s cache off in the release jobs', () => {
    const release = miseActionSteps.filter(({ name }) => name === 'release.yml');
    expect(release.length).toBeGreaterThan(0);
    for (const { inputs } of release) expect(inputs).toMatch(/\n {10}cache: false\n/);
  });

  it('cache the pnpm store keyed on the lockfile in the jobs that install', () => {
    for (const { workflow, job, text } of allJobs) {
      if (CONTAINER_JOBS.includes(`${workflow} ${job}`)) continue;
      if (!text.includes('pnpm install')) continue;
      expect(text, `${workflow} ${job}`).toMatch(
        /key: pnpm-store-\$\{\{ runner\.os \}\}-\$\{\{ runner\.arch \}\}-\$\{\{ hashFiles\('pnpm-lock\.yaml'\) \}\}/,
      );
    }
  });

  // A store restored by a `restore-keys` prefix misses the exact key, so it is
  // saved again under the new lockfile's key with every old package still in
  // it: each lockfile change grows the archive against the repository's 10 GB
  // cache limit. A pnpm store cache restores only its exact key, or prunes the
  // store when it restores a near miss.
  it('restore a pnpm store only by its exact key, or prune a near miss', () => {
    const storeCaches = allJobs.flatMap(({ workflow, job, text }) =>
      text
        .split('\n      - ')
        .filter((step) => step.includes('path: ${{ steps.pnpm-store.outputs.path }}'))
        .map((step) => ({ name: `${workflow} ${job}`, step, job: text })),
    );
    expect(storeCaches.length).toBeGreaterThan(0);
    for (const { name, step, job } of storeCaches) {
      if (!step.includes('restore-keys:')) continue;
      expect(
        job,
        `${name} restores a pnpm store by a restore-keys prefix without pruning it; drop restore-keys or run pnpm store prune`,
      ).toMatch(/\n {6}(?:- | {2})run: pnpm store prune\n/);
    }
  });
});

describe('the rust job', () => {
  const rust =
    allJobs.find(({ workflow, job }) => workflow === 'ci.yml' && job === 'rust')?.text ?? '';
  const mise = read('mise.toml');

  it.each(['rust:fmt', 'rust:clippy', 'rust:doctest', 'rust:test', 'rust:conformance'])(
    'runs the mise task %s, which mise.toml defines',
    (task) => {
      expect(mise).toContain(`[tasks."${task}"]`);
      expect(rust).toContain(`run: mise run ${task}\n`);
    },
  );

  it.each(['rust:fmt', 'rust:clippy', 'rust:doctest', 'rust:test'])(
    'spells out none of the command the task %s runs',
    (task) => {
      const command = new RegExp(`\\[tasks\\."${task}"\\][^[]*?\\nrun = "([^"]+)"`).exec(mise)?.[1];
      expect(command, `${task} runs one command`).toMatch(/^cargo /);
      expect(rust).not.toContain(`run: ${command ?? ''}\n`);
    },
  );

  it('spells out none of the conformance run', () => {
    expect(rust).not.toContain('test/integration/http-conformance.test.ts');
  });
});

describe('the migrate task', () => {
  const mise = read('mise.toml');
  const task = /\n\[tasks\.migrate\]\n([\s\S]*?)(?=\n\[|$)/.exec(mise)?.[1] ?? '';

  it('runs infinity-cube migrate on the store it is given', () => {
    expect(task, 'mise.toml defines [tasks.migrate]').not.toBe('');
    expect(task).toMatch(/\nusage = 'arg "<store>"/);
    expect(task).toContain(
      'cargo run -p infinity-cube --locked -q -- migrate --store "${usage_store?}"',
    );
  });

  it.each([
    ['ci.yml', 'postgres', 'postgres'],
    ['ci.yml', 'sqlite', 'sqlite'],
    ['persistence-cost.yml', 'measure', 'postgres'],
  ])('is how %s %s migrates %s', (workflow, job, store) => {
    const text =
      allJobs.find((entry) => entry.workflow === workflow && entry.job === job)?.text ?? '';
    expect(text, `${workflow} ${job}`).toContain(`mise run migrate ${store}\n`);
    expect(text, `${workflow} ${job}`).not.toMatch(/run: .*cargo run .*-- migrate/);
  });
});
