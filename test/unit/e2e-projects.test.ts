import { describe, expect, it } from 'vitest';
import rootManifest from '../../package.json';
import playwrightConfig from '../../playwright.config';
import { e2eAggregateOf } from '../../packages/app/e2e/vite-server';

/**
 * `e2e:fixture` selects a Playwright project by name, and the name it asks for
 * is a literal in a JSON script that no compiler reads. `projects.ts` argues
 * correctly that this is safe — Playwright answers an unknown project by
 * failing outright, so nothing silently runs the wrong catalog — but "fails
 * loudly" there means at the end of an e2e run someone chose to start. Here it
 * is `pnpm verify`, before the rename is committed.
 *
 * Its sibling `NEW_SPACE_PROJECT` needs no such guard: that name is *compared*
 * in `projects.ts`, so it is already a shared constant rather than a copy.
 * The copies of every project name in CI's `e2e` matrix are held by
 * `ci-e2e-engines.test.ts`.
 */

/** The name `--project=` asks for, or `undefined` if the script stopped naming
 *  one — which is itself a change this test should notice. */
function selectedProject(script: string): string | undefined {
  return /--project[= ](\S+)/.exec(script)?.[1];
}

/** Every project the config declares, in declaration order. A name is optional
 *  to Playwright — an unnamed project is legal and simply unselectable — so the
 *  gap is carried through rather than filtered away, and `--project=` naming one
 *  of those would fail the containment check as it should. */
function declaredProjects(): (string | undefined)[] {
  return (playwrightConfig.projects ?? []).map((project) => project.name);
}

describe('e2e:fixture project selection', () => {
  it('asks for a project the Playwright config declares', () => {
    const requested = selectedProject(rootManifest.scripts['e2e:fixture']);

    expect(requested).toBeTypeOf('string');
    expect(declaredProjects()).toContain(requested);
  });

  it('selects one of the projects rather than all of them', () => {
    // The whole point of the script is to run less than `pnpm e2e` does. A
    // config down to a single project would make it a synonym, and the
    // separation the development guide promises would be gone without the script changing.
    expect(declaredProjects().length).toBeGreaterThan(1);
  });
});

/**
 * ADR 0157 makes WebKit a supported engine: every behaviour `pnpm e2e` tests
 * holds there as it does in Chromium. A WebKit project is a second declaration
 * of what a Chromium one selects, and nothing but this makes the two agree, so
 * a spec added to one engine's ignore list alone would quietly stop running
 * in the other.
 */
describe('the WebKit projects', () => {
  const projects = playwrightConfig.projects ?? [];
  const named = (name: string) => projects.find((project) => project.name === name);
  const engineOf = (name: string) => named(name)?.use?.defaultBrowserType;
  const selectionOf = (name: string) => {
    const project = named(name);
    return { testMatch: project?.testMatch, testIgnore: project?.testIgnore };
  };

  it.each([
    ['webkit', 'chromium'],
    ['new-space-webkit', 'new-space'],
  ])('%s runs the specs %s runs, in WebKit', (webkit, chromium) => {
    expect(engineOf(chromium)).toBe('chromium');
    expect(engineOf(webkit)).toBe('webkit');
    expect(selectionOf(webkit)).toEqual(selectionOf(chromium));
  });

  it('leaves no project to a third engine', () => {
    expect(declaredProjects().toSorted()).toEqual([
      'chromium',
      'new-space',
      'new-space-webkit',
      'webkit',
    ]);
  });

  it.each([
    ['chromium', 'copy'],
    ['webkit', 'copy'],
    ['new-space', 'init'],
    ['new-space-webkit', 'init'],
  ])('%s runs an Aggregate of kind %s', (project, kind) => {
    expect(e2eAggregateOf(project).kind).toBe(kind);
  });
});
