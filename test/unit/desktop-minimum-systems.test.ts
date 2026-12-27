import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

/*
 * The desktop application draws in the system's own WebKit, so it declares the
 * oldest system whose WebKit has the native `Uint8Array` base64 and hex codecs
 * and passes the suite (ADRs 0071 and 0157): a macOS version in the bundle, and
 * a WebKitGTK version in the `.deb`'s dependencies. The same two versions are
 * restated in UI-110 and in the platform-floor rule, for a reader who never
 * opens the bundle configuration. Nothing else makes the copies agree.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const bundle = z
  .object({
    bundle: z.object({
      macOS: z.object({ minimumSystemVersion: z.string() }),
      linux: z.object({
        deb: z.object({ depends: z.array(z.string()) }),
        rpm: z.object({ depends: z.array(z.string()) }),
      }),
    }),
  })
  .parse(JSON.parse(read('packages/desktop/src-tauri/tauri.conf.json'))).bundle;

/** The one line of a document that states a rule, found by how it opens. */
const ruleIn = (path: string, opening: string): string =>
  read(path)
    .split('\n')
    .find((line) => line.startsWith(opening)) ?? '';

describe('the desktop application’s minimum systems', () => {
  // macOS Sequoia 15.2 is the macOS that ships Safari 18.2, the release
  // WebKit's own notes give for the codecs.
  it('declares macOS 15.2 in the bundle', () => {
    expect(bundle.macOS.minimumSystemVersion).toBe('15.2');
  });

  // WebKitGTK 2.46.1 is the oldest whose JavaScriptCore answered with the
  // codecs when it was run; 2.44.0 answered without them.
  it('declares WebKitGTK 2.46.1 in the `.deb`', () => {
    expect(bundle.linux.deb.depends).toEqual(['libwebkit2gtk-4.1-0 (>= 2.46.1)']);
  });

  // The `.deb` writes its entries into a `Depends:` field, where `name (>= v)`
  // is a version relation. The `.rpm` gets each entry as the name of a
  // capability with no version, so an entry is a name and nothing more.
  it('names each `.rpm` dependency as one capability, with no version relation', () => {
    expect(bundle.linux.rpm.depends).toEqual(['webkit2gtk4.1']);
    for (const dependency of bundle.linux.rpm.depends) {
      expect(dependency).toMatch(/^[^\s<>=]+$/);
    }
  });

  it.each([
    ['UI-110', 'docs/requirements/ui.md', '- **UI-110**'],
    [
      'the platform-floor rule',
      'docs/agents/build-tooling.md',
      '- **Native `Uint8Array` codecs set the platform floor',
    ],
  ])('%s states both minimums', (_name, path, opening) => {
    const rule = ruleIn(path, opening);

    expect(rule).toContain(`macOS ${bundle.macOS.minimumSystemVersion}`);
    expect(rule).toContain('WebKitGTK 2.46.1');
  });
});
