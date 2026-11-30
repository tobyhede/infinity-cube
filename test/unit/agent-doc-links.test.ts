import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

const checker = resolve('.scratch/requirements-rewrite/check-links.py');
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'agent-guide-links-'));
  execFileSync('git', ['init', '--quiet'], { cwd: root });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function check(instructions: string) {
  writeFileSync(join(root, 'AGENTS.md'), instructions);
  return spawnSync('python3', [checker, root, '--agent-docs'], { encoding: 'utf8' });
}

it.each([
  ['[procedure][owner]\n\n[owner]: missing.md#steps', 'missing.md#steps'],
  ['[procedure](<missing guide.md>)', 'missing guide.md'],
])('reports the missing destination in %s', (instructions, target) => {
  const result = check(instructions);
  expect(result.stdout).toContain(`AGENTS.md -> ${target}`);
  expect(result.status).toBe(1);
});

it('resolves a same-page link to a Setext heading', () => {
  expect(check('Steps\n-----\n\n[procedure](#steps)').status).toBe(0);
});

it('ignores example links inside tilde fences', () => {
  expect(check('~~~md\n[example](missing.md)\n~~~').status).toBe(0);
});

const shimsAnchor = 'AGENTS.md#set-up-mise-shims';
const publicShimsLink = `https://github.com/tobyhede/infinity-cube/blob/main/${shimsAnchor}`;

it.each([
  ['README.md', shimsAnchor],
  ['packages/desktop/README.md', `../../${shimsAnchor}`],
  ['plugins/infinity-cube/skills/infinity-cube-authoring/SKILL.md', publicShimsLink],
  ['plugins/infinity-cube/skills/infinity-cube-getting-started/SKILL.md', publicShimsLink],
])('checks the shims guide anchor linked from %s', (source, target) => {
  const path = join(root, source);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `[Set up mise shims](${target})`);

  const broken = check('# Configure your shells');
  expect(broken.status).toBe(1);
  expect(broken.stdout).toContain(`BROKEN ${source} -> ${target} (missing anchor)`);
  expect(check('# Set up mise shims').status).toBe(0);
});
