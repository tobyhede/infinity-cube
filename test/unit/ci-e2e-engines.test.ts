import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import playwrightConfig from '../../playwright.config';
import { jobsOf } from '../support/workflow-jobs';

/*
 * ADR 0157 has CI run the end-to-end suite in WebKit beside Chromium, and a
 * failure there fail the change. The `e2e` job does it with one matrix leg per
 * engine and shard, each leg naming the Playwright projects it runs. Those
 * names are copies in a YAML file no compiler reads, so a project the config
 * declares and no leg names would simply never run in CI, and the gate would
 * stay green. This holds the workflow's copies to the config.
 *
 * The file is scanned rather than parsed, as `ci-container-image-pin.test.ts`
 * explains.
 */

const workflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');

const jobText = (job: string): string =>
  jobsOf(workflow).find((entry) => entry.job === job)?.text ?? '';

const e2e = jobText('e2e');

/** The projects each engine's legs select, from the matrix's `include` entries. */
const projectsByEngine = new Map(
  [...e2e.matchAll(/^ {10}- engine: (\S+)\n {12}projects: (.+)$/gm)].map((entry) => [
    entry[1] ?? '',
    [...(entry[2] ?? '').matchAll(/--project=(\S+)/g)].map((project) => project[1] ?? ''),
  ]),
);

const engineOfProject = (name: string): string | undefined =>
  (playwrightConfig.projects ?? []).find((project) => project.name === name)?.use
    ?.defaultBrowserType;

describe('the e2e job', () => {
  it('has a leg for each engine and shard', () => {
    expect(e2e).toMatch(/^ {8}engine: \[chromium, webkit\]$/m);
    expect(e2e).toMatch(/^ {8}shard: \[1, 2, 3\]$/m);
    expect([...projectsByEngine.keys()]).toEqual(['chromium', 'webkit']);
  });

  it('runs every project the Playwright config declares, each in one engine', () => {
    const selected = [...projectsByEngine.values()].flat();
    const declared = (playwrightConfig.projects ?? []).map((project) => project.name);

    expect(selected.toSorted()).toEqual(declared.toSorted());
  });

  it('gives each engine only the projects that drive it', () => {
    for (const [engine, projects] of projectsByEngine) {
      for (const project of projects) {
        expect(engineOfProject(project), `${project} in the ${engine} legs`).toBe(engine);
      }
    }
  });

  it('runs the projects its leg names, on its shard', () => {
    expect(e2e).toContain('- run: pnpm e2e ${{ matrix.projects }} --shard=${{ matrix.shard }}/3');
  });

  // `upload-artifact` refuses a second upload under a name already claimed in
  // the same run, and a Chromium and a WebKit leg can fail on one shard.
  it('names a failure report by engine and shard', () => {
    expect(e2e).toContain('name: playwright-report-${{ matrix.engine }}-shard-${{ matrix.shard }}');
  });

  // A red WebKit leg fails the change only if the gate reads this job.
  it('is required by the CI passed gate', () => {
    const needs = /^ {4}needs:\n {6}\[\n([\s\S]*?)\n {6}\]$/m.exec(jobText('ci'))?.[1] ?? '';

    expect(needs.split('\n').map((line) => line.trim().replace(/,$/, ''))).toContain('e2e');
  });
});
