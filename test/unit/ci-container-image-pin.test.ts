import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * The Playwright image pin lives in more than one job — `e2e` and
 * `ladle-mount` each declare it — and nothing in the workflow makes the copies agree. The
 * Node pin cannot: both jobs replace the image's Node with the one `mise.toml`
 * pins, whichever image version they run. So a bump that moves one pin and
 * forgets the other leaves the second job silently running the old image, and
 * what finally surfaces is a browser/`@playwright/test` mismatch that reads as
 * a lockfile problem rather than as the pin nobody moved.
 *
 * The file is scanned rather than parsed: no YAML parser is a declared
 * dependency of this repo, and pulling one in for this would be a heavier
 * change than the invariant is worth. The shape being matched is fixed by the
 * workflow's own formatting, which `prettier` holds steady.
 */

const workflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');

type ContainerJob = { readonly job: string; readonly image: string; readonly options: string };

const containerJobs = ((): readonly ContainerJob[] => {
  const found: ContainerJob[] = [];
  let job: string | undefined;
  let inContainer = false;
  let image: string | undefined;
  let options: string | undefined;

  const flush = () => {
    if (job !== undefined && image !== undefined) {
      found.push({ job, image, options: options ?? '' });
    }
    inContainer = false;
    image = undefined;
    options = undefined;
  };

  for (const line of workflow.split('\n')) {
    const jobHeader = /^ {2}([a-z][a-z0-9_-]*):$/.exec(line);
    if (jobHeader?.[1] !== undefined) {
      flush();
      job = jobHeader[1];
      continue;
    }
    if (/^ {4}container:$/.test(line)) {
      inContainer = true;
      continue;
    }
    if (!inContainer) continue;

    const imageLine = /^ {6}image: (.+)$/.exec(line);
    if (imageLine?.[1] !== undefined) {
      image = imageLine[1].trim();
      continue;
    }
    const optionsLine = /^ {6}options: (.+)$/.exec(line);
    if (optionsLine?.[1] !== undefined) options = optionsLine[1].trim();
  }
  flush();

  return found;
})();

/** One job's lines, from its header to the next job's, or '' when it has none. */
const jobText = (job: string): string => {
  const lines = workflow.split('\n');
  const start = lines.indexOf(`  ${job}:`);
  if (start === -1) return '';
  const end = lines.findIndex(
    (line, index) => index > start && /^ {2}[a-z][a-z0-9_-]*:$/.test(line),
  );
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
};

describe('ci.yml container jobs', () => {
  // Not a count assertion on purpose. Consolidating the browser jobs behind a
  // `strategy.matrix` would leave exactly one container block and every
  // invariant below would still hold, so pinning the number here would fail a
  // refactor that is strictly an improvement. This guards only against the
  // scan silently matching nothing — a formatting change that broke it would
  // otherwise turn every test below green and prove nothing.
  it('are found by the scan', () => {
    expect(containerJobs.length).toBeGreaterThan(0);
    expect(containerJobs.map((entry) => entry.job)).toEqual(
      expect.arrayContaining(['e2e', 'ladle-mount']),
    );
  });

  it('pin one image reference between them', () => {
    const distinct = [...new Set(containerJobs.map((entry) => entry.image))];

    expect(distinct).toHaveLength(1);
  });

  it('pin that reference by tag and by digest', () => {
    for (const { job, image } of containerJobs) {
      expect(image, `${job} must pin a tag`).toMatch(/^[^:]+:[^@]+@/);
      expect(image, `${job} must pin a digest`).toMatch(/@sha256:[0-9a-f]{64}$/);
    }
  });

  // ADR 0071 keeps the Playwright image and overlays the pinned Node with
  // `actions/setup-node`, which reads the pin from `mise.toml` from v7.1.0 on.
  // The jobs without a container install Node through `jdx/mise-action`
  // instead (ADR 0185).
  it('overlay the Node mise.toml pins without replacing the Playwright image', () => {
    for (const job of ['e2e', 'ladle-mount']) {
      const steps = jobText(job);
      const setupNode =
        /- uses: actions\/setup-node@[0-9a-f]{40} # v(\d+)\.(\d+)\.\d+\n {8}with:\n {10}node-version-file: (\S+)\n/.exec(
          steps,
        );

      expect(setupNode, `${job} must run actions/setup-node`).not.toBeNull();
      const major = Number(setupNode?.[1]);
      const minor = Number(setupNode?.[2]);
      expect(
        major > 7 || (major === 7 && minor >= 1),
        `${job} needs setup-node v7.1.0 or later, which reads mise.toml`,
      ).toBe(true);
      expect(setupNode?.[3], `${job} must read the Node pin from mise.toml`).toBe('mise.toml');
      expect(steps, `${job} must not install Node a second time`).not.toContain('jdx/mise-action');
    }
  });

  // `--ipc=host` because the default 64MB `/dev/shm` makes Chromium run out of
  // memory and crash, and `--init` because Actions holds the container open for
  // the whole job, so an orphaned browser helper reparents onto a PID 1 that
  // never waits on it.
  it('run Chromium with a usable /dev/shm and a process reaper', () => {
    for (const { job, options } of containerJobs) {
      expect(options, `${job} must set --ipc=host`).toContain('--ipc=host');
      expect(options, `${job} must set --init`).toContain('--init');
    }
  });
});
