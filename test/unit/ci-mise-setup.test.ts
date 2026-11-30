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

const STORE_PATH = 'path: ${{ steps.pnpm-store.outputs.path }}';
const REQUIRED_STORE_CACHE_JOBS = [
  ...CONTAINER_JOBS,
  'ci.yml static-checks',
  'ci.yml coverage',
  'ci.yml postgres',
  'ci.yml sqlite',
  'ci.yml rust',
  'persistence-cost.yml measure',
  'release.yml build',
  'release.yml desktop',
  'rust-toolchain.yml stale',
];

const jobSteps = (text: string): string[] => {
  const steps = text.split('\n    steps:\n', 2)[1]?.split(/\n {4}[\w-]+:/, 1)[0] ?? '';
  const indent = /^( *)- /m.exec(steps)?.[1];
  return indent === undefined ? [] : steps.split(new RegExp(`^${indent}- `, 'm')).slice(1);
};

// A prefix restore can carry old packages into the next cache. Lockfile
// changes start a fresh cache so the archives do not accumulate those packages.
const checkPnpmStoreCaches = (jobs: typeof allJobs): void => {
  const required = new Set(REQUIRED_STORE_CACHE_JOBS);
  const cached = new Set<string>();
  for (const { workflow, job, text } of jobs) {
    const name = `${workflow} ${job}`;
    const steps = jobSteps(text);
    if (
      steps.some((step) =>
        step
          .split('\n')
          .some((line) => !line.trimStart().startsWith('#') && line.includes('pnpm install')),
      )
    ) {
      required.add(name);
    }

    for (const step of steps) {
      if (!step.split('\n').some((line) => line.trim() === STORE_PATH)) continue;
      cached.add(name);
      const key = CONTAINER_JOBS.includes(name)
        ? /key: pnpm-store-(e2e|ladle)-\$\{\{ runner\.os \}\}-\$\{\{ hashFiles\('pnpm-lock\.yaml'\) \}\}/
        : /key: pnpm-store-\$\{\{ runner\.os \}\}-\$\{\{ runner\.arch \}\}-\$\{\{ hashFiles\('pnpm-lock\.yaml'\) \}\}/;
      expect(step, `${name} should key its pnpm store cache on the lockfile`).toMatch(key);
      expect(
        step,
        `${name} should restore its pnpm store only by the exact key; drop restore-keys`,
      ).not.toMatch(/^ +restore-keys:/m);
    }
  }

  for (const name of required) {
    expect(cached.has(name), `${name} should have a pnpm store cache`).toBe(true);
  }
};

const withChangedCacheJob = (change: (text: string) => string) =>
  allJobs.map((job) =>
    job.workflow === 'ci.yml' && job.job === 'static-checks'
      ? { ...job, text: change(job.text) }
      : job,
  );

describe('the pnpm store cache guard', () => {
  it.each(['before', 'after'])(
    'rejects a pnpm store restore prefix even with a prune %s install',
    (position) => {
      const jobs = withChangedCacheJob((text) => {
        const prefixed = text.replace(
          STORE_PATH,
          `${STORE_PATH}\n          restore-keys: pnpm-store-`,
        );
        const anchor =
          position === 'before' ? '    steps:' : '      - run: pnpm install --frozen-lockfile';
        return prefixed.replace(anchor, `${anchor}\n      - run: pnpm store prune`);
      });

      expect(() => checkPnpmStoreCaches(jobs)).toThrow(/static-checks.*restore-keys/);
    },
  );

  it('rejects a missing store cache even when other jobs cache the store', () => {
    const jobs = withChangedCacheJob((text) => text.replace(STORE_PATH, 'path: other-cache'));

    expect(() => checkPnpmStoreCaches(jobs)).toThrow(/static-checks.*pnpm store cache/);
  });

  it('ignores another cache’s restore prefix at a different step indent', () => {
    const jobs = withChangedCacheJob((text) =>
      [
        text.trimEnd(),
        '      - uses: actions/cache@v6',
        '        with:',
        '          path: other-cache',
        '          key: other-key',
        '          restore-keys: other-',
      ]
        .join('\n')
        .replace(/^ {6}/gm, '        '),
    );

    expect(() => checkPnpmStoreCaches(jobs)).not.toThrow();
  });
});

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

  it('caches the pnpm store in the jobs that install and restores only the exact lockfile key', () => {
    checkPnpmStoreCaches(allJobs);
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
