import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * ADR 0200: `@project/host-process` is test tooling, so no product code
 * imports it, and the suites that start a host as its own process do. Linted
 * at real files, so these are the zones the rule actually applies.
 */
const eslint = new ESLint({ cwd: process.cwd(), overrideConfigFile: 'eslint.config.js' });

const lintHostProcessImport = async (filePath: string): Promise<readonly string[]> => {
  const [result] = await eslint.lintText(
    `import { freePort } from '@project/host-process'; void freePort;`,
    { filePath },
  );
  return (result?.messages ?? [])
    .filter(({ message }) => message.includes('@project/host-process'))
    .map(({ message }) => message);
};

describe('@project/host-process import restrictions', () => {
  it.each([
    'src/cli/arguments.ts',
    'packages/app/src/main.tsx',
    'packages/core/src/index.ts',
    'packages/plugins/src/domain.ts',
    'packages/plugin-ur/src/domain.ts',
  ])('rejects it from product code, %s', async (file) => {
    expect(await lintHostProcessImport(file)).not.toHaveLength(0);
  });

  it.each([
    'packages/app/e2e/rust-host.ts',
    'conformance/http/host-process.ts',
    'test/support/restart-proof-host.ts',
  ])('permits it in a suite that starts a host, %s', async (file) => {
    expect(await lintHostProcessImport(file)).toEqual([]);
  });
});
