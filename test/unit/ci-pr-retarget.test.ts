import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
const jobsBehindGate = [
  'static-checks',
  'coverage',
  'postgres',
  'sqlite',
  'e2e',
  'ladle-mount',
  'rust',
  'crap-rust',
];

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
  const script = gate.split(/^ {8}run: \|\n/m)[1];
  expect(script).toBeDefined();
  const results = jobsBehindGate.map((id) => {
    const variable = new RegExp(`^ {10}([A-Z0-9_]+): .*needs\\.${id}\\.result`, 'm').exec(
      gate,
    )?.[1];
    expect(variable, id).toBeDefined();
    return variable ?? '';
  });
  const passed = Object.fromEntries(results.map((variable) => [variable, 'success']));
  expect(spawnSync('sh', ['-c', script ?? 'exit 2'], { env: passed }).status).toBe(0);
  for (const variable of results) {
    expect(
      spawnSync('sh', ['-c', script ?? 'exit 2'], { env: { ...passed, [variable]: 'skipped' } })
        .status,
      variable,
    ).toBe(1);
  }
});
