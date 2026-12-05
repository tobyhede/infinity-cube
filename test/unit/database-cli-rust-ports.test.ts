import { describe, expect, it } from 'vitest';

import { casesOf, markedIn } from '../support/case-names';

/*
 * `infinity-cube import` and `infinity-cube export` answer as `pnpm cube
 * import` and `pnpm cube export` do (issue #617). Each case of the
 * TypeScript SQLite CLI file is ported by a Rust process test carrying the
 * line `// Case: <name>` above it in the Rust CLI's import and export tests.
 * TypeScript is the reference; nothing here changes it.
 */

const TYPESCRIPT = 'test/integration/sqlite-infinity-cube-cli.test.ts';
const RUST = 'crates/cli/tests/import_export.rs';

describe('the Rust CLI ports of the SQLite import and export cases', () => {
  const cases = casesOf(TYPESCRIPT);
  const marked = markedIn([RUST]);

  it('reads the cases of the TypeScript file', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it('ports every case of the TypeScript file', () => {
    expect(cases.filter((name) => !marked.includes(name))).toEqual([]);
  });

  it('marks no case the TypeScript file does not declare, and none twice', () => {
    expect(marked.filter((name) => !cases.includes(name))).toEqual([]);
    expect(marked.filter((name, index) => marked.indexOf(name) !== index)).toEqual([]);
  });
});
