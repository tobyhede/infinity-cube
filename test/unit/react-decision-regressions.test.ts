import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const gatePath = 'test/unit/react-applies-decisions.test.ts';
const gate = readFileSync(new URL('./react-applies-decisions.test.ts', import.meta.url), 'utf8');
const dependencies = fileURLToPath(new URL('../../node_modules', import.meta.url));
const existing = 'packages/app/src/UseMeasuredWidth.tsx';
const wrapper = 'packages/app/src/useReportedZoom.ts';
const fresh = 'packages/app/src/NewMeasuredWidth.tsx';

function gateSource(entries: string): string {
  return gate.replace(
    /const CEILING = new Map<string, Ceiling>\([\s\S]*?\n\);/,
    `const CEILING = new Map<string, Ceiling>(Object.entries({ ${entries} }));`,
  );
}

interface Fixture {
  readonly write: (path: string, content: string) => void;
  readonly git: (...args: string[]) => string;
  readonly remove: (path: string) => void;
  readonly run: (base?: string) => { readonly status: number | null; readonly output: string };
}

function withFixture(check: (fixture: Fixture) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'react-decision-gate-'));
  const write = (path: string, content: string): void => {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  };
  const git = (...args: string[]): string =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  try {
    git('init', '--quiet');
    symlinkSync(dependencies, join(root, 'node_modules'), 'dir');
    write('.gitignore', 'node_modules/\n');
    write(
      'vitest.config.mts',
      "export default { cacheDir: '.vite', test: { include: ['test/unit/*.test.ts'] } };",
    );
    check({
      write,
      git,
      remove: (path) => rmSync(join(root, path)),
      run: (base) => {
        const run = spawnSync(
          process.execPath,
          [join(dependencies, 'vitest/vitest.mjs'), 'run', '--maxWorkers=1', '--minWorkers=1'],
          {
            cwd: root,
            encoding: 'utf8',
            env: { ...process.env, REACT_DECISION_BASE_SHA: base ?? '' },
          },
        );
        if (run.error !== undefined) throw run.error;
        return { status: run.status, output: `${run.stdout}\n${run.stderr}` };
      },
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function commitFixture(git: Fixture['git'], ...paths: string[]): string {
  git('add', ...paths);
  git(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.test',
    'commit',
    '--quiet',
    '--no-gpg-sign',
    '-m',
    'Record the base',
  );
  return git('rev-parse', 'HEAD');
}

describe('React decision gate regressions', () => {
  it('rejects increased or new ceilings even when the new sites match them', () => {
    withFixture(({ write, git, run }) => {
      write(gatePath, gateSource(`'${existing}': { calculation: 1 }`));
      write(existing, 'export function UseMeasuredWidth(n: number) { return n * 2; }');
      const base = commitFixture(git, gatePath, existing);
      write(
        gatePath,
        gateSource(`'${existing}': { calculation: 2 }, '${fresh}': { calculation: 1 }`),
      );
      write(existing, 'export function UseMeasuredWidth(n: number) { return n * 2 + 1; }');
      write(fresh, 'export function NewMeasuredWidth(n: number) { return n * 2; }');
      const result = run(base);
      expect(result.output).toContain(`${existing}: calculation ceiling 1 → 2`);
      expect(result.output).toContain(`${fresh}: calculation ceiling 0 → 1`);
      expect(result.status).toBe(1);
    });
  });

  it('accepts first introduction of the gate but does not accept a missing base commit', () => {
    withFixture(({ write, git, run }) => {
      write(existing, 'export function UseMeasuredWidth(n: number) { return n * 2; }');
      const base = commitFixture(git, existing);
      write(gatePath, gateSource(`'${existing}': { calculation: 1 }`));
      const introduced = run(base);
      expect(introduced.status, introduced.output).toBe(0);

      const missing = run('a'.repeat(40));
      expect(missing.status, missing.output).toBe(1);
      expect(missing.output).toContain('git ls-tree');
    });
  });

  it('counts a TypeScript hook that calls a local hook without importing React', () => {
    withFixture(({ write, run }) => {
      write(gatePath, gateSource(''));
      write(
        wrapper,
        [
          "import { useCameraMoving } from './camera-moving';",
          'export function useReportedZoom(view: { zoom: number }) {',
          '  useCameraMoving();',
          '  return view.zoom * 2;',
          '}',
        ].join('\n'),
      );
      const result = run();
      expect(result.output).toContain(`${wrapper}: calculation 1/0 at 4`);
      expect(result.status).toBe(1);
    });
  });

  it('checks the remaining sources after an unstaged deletion', () => {
    withFixture(({ write, git, remove, run }) => {
      write(gatePath, gateSource(`'${fresh}': { calculation: 1 }`));
      write(existing, 'export function UseMeasuredWidth(n: number) { return n; }');
      write(fresh, 'export function NewMeasuredWidth(n: number) { return n * 2; }');
      git('add', existing);
      remove(existing);
      const result = run();
      expect(result.status, result.output).toBe(0);
    });
  });
});
