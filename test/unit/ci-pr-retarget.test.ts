import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const workflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const push = /^ {2}push:\n {4}branches: \[main\]$/m;
const pullRequestTypes = /^ {2}pull_request:\n {4}types: \[(.+)\]$/m;
const baseChangedToMain = "github.base_ref == 'main' && github.event.changes.base.ref.from != ''";

it('subscribes to a base edit on an existing PR without dropping the usual CI events', () => {
  expect(workflow).toMatch(push);
  expect(pullRequestTypes.exec(workflow)?.[1]?.split(', ')).toEqual([
    'opened',
    'reopened',
    'synchronize',
    'edited',
  ]);
  expect(workflow).toContain(baseChangedToMain);
});

const fullEvent = `(github.event.action != 'edited' || (${baseChangedToMain}))`;
const gate = workflow.split(/^ {2}ci:\n/m)[1] ?? '';
// A flow sequence on one line, or wrapped one id per line once it outgrows it.
const jobsBehindGate = (/^ {4}needs:\n\s*\[([^\]]+)\]$/m.exec(gate)?.[1] ?? '')
  .split(',')
  .map((id) => id.trim())
  .filter((id) => id !== '' && id !== 'reuse-pr-ci');

it('keeps metadata edits out of both the full run queue and the required check', () => {
  const group = /^ {2}group: (.+)$/m.exec(workflow)?.[1];
  expect(group).toBe(
    "ci-${{ github.workflow }}-${{ github.ref }}${{ github.event.action == 'edited' && !(" +
      baseChangedToMain +
      ") && '-metadata' || '' }}",
  );
  expect(workflow).toMatch(/^ {2}cancel-in-progress: true$/m);
  expect(gate).toContain(`name: \${{ ${fullEvent} && 'CI passed' || 'PR metadata edit (no CI)' }}`);
  expect(gate).toContain(`if: \${{ !cancelled() && ${fullEvent} }}`);
  for (const id of [...jobsBehindGate, 'rust-windows']) {
    const job = workflow.split(`\n  ${id}:\n`)[1]?.split(/^ {2}\S/m)[0];
    expect(job, id).toContain(`if: \${{ !cancelled() && ${fullEvent} &&`);
  }
});

it('passes the gate only after every required check succeeds on a pull request', () => {
  const script = gate.split(/^ {8}run: \|\n/m)[1] ?? '';
  expect(script).not.toBe('');
  expect(jobsBehindGate).toContain('static-checks');
  const results = jobsBehindGate.map((id) => {
    const variable = new RegExp(`^ {10}([A-Z0-9_]+): .*needs\\.${id}\\.result`, 'm').exec(
      gate,
    )?.[1];
    expect(variable, id).toBeDefined();
    return variable ?? '';
  });
  const passed = Object.fromEntries(results.map((variable) => [variable, 'success']));
  expect(spawnSync('sh', ['-c', script], { env: passed }).status).toBe(0);
  for (const variable of results) {
    expect(
      spawnSync('sh', ['-c', script], { env: { ...passed, [variable]: 'skipped' } }).status,
      variable,
    ).toBe(1);
  }
});

const verifyGate = workflow.split(/^ {8}id: verify-gate\n/m)[1]?.split(/\n\n/)[0] ?? '';
const verifyGateScript = (verifyGate.split(/^ {8}run: \|\n/m)[1] ?? '').replace(/^ {10}/gm, '');
const tree = 'tree-of-main';
const gatePassed = { name: 'CI passed', conclusion: 'success' };
const metadataEdit = {
  name: "(github.event.action != 'edited' || (...)) && 'CI passed' || 'PR metadata edit (no CI)'",
  conclusion: 'skipped',
};

interface Run {
  readonly id: number;
  readonly tree: string;
  readonly jobPages: readonly (readonly { name: string; conclusion: string }[])[];
}

// Runs are listed newest first, as the REST API returns them. The stub answers
// the runs listing and each run's paginated jobs as `gh api --paginate` would:
// one JSON document per page, back to back.
function reusesRun(runs: readonly Run[]): boolean {
  const dir = mkdtempSync(join(tmpdir(), 'verify-gate-'));
  writeFileSync(
    join(dir, 'runs.json'),
    JSON.stringify({
      workflow_runs: runs.map((run) => ({ id: run.id, head_commit: { tree_id: run.tree } })),
    }),
  );
  for (const run of runs) {
    writeFileSync(
      join(dir, `jobs-${String(run.id)}.json`),
      run.jobPages.map((jobs) => JSON.stringify({ jobs })).join('\n'),
    );
  }
  writeFileSync(
    join(dir, 'gh'),
    [
      '#!/usr/bin/env bash',
      'for arg; do case "$arg" in',
      `  */actions/workflows/*/runs*) cat '${dir}/runs.json'; exit ;;`,
      `  */actions/runs/*/jobs*) id=\${arg#*/actions/runs/}; cat "${dir}/jobs-\${id%%/*}.json"; exit ;;`,
      'esac; done; exit 1',
    ].join('\n'),
  );
  chmodSync(join(dir, 'gh'), 0o755);
  const output = join(dir, 'output');
  writeFileSync(output, '');
  const result = spawnSync('bash', ['-eo', 'pipefail', '-c', verifyGateScript], {
    env: {
      PATH: `${dir}:${process.env['PATH'] ?? ''}`,
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_OUTPUT: output,
      TREE: tree,
      RUN_ID: String(runs[0]?.id ?? 0),
    },
  });
  expect(result.status, result.stderr.toString()).toBe(0);
  return readFileSync(output, 'utf8').includes('should_skip=true');
}

it('reuses PR CI on main only when a run on the same tree passed the required gate', () => {
  expect(verifyGateScript).not.toBe('');
  const full = { id: 1, tree, jobPages: [[gatePassed]] };
  const edit = { id: 2, tree, jobPages: [[metadataEdit]] };
  expect(reusesRun([edit, full]), 'a later metadata edit hides the full run').toBe(true);
  expect(reusesRun([edit]), 'only a metadata edit').toBe(false);
  expect(
    reusesRun([{ id: 3, tree, jobPages: [[{ name: 'CI passed', conclusion: 'failure' }]] }]),
    'the gate failed',
  ).toBe(false);
  expect(
    reusesRun([
      { id: 4, tree, jobPages: [[{ name: 'rust', conclusion: 'success' }], [gatePassed]] },
    ]),
    'the gate is on a later page of jobs',
  ).toBe(true);
  expect(
    reusesRun([{ id: 5, tree: 'another-tree', jobPages: [[gatePassed]] }]),
    'the passing run tested other files',
  ).toBe(false);
});
