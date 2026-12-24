import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SpaceSnapshot } from '@project/core';
import { type SpaceRepository, AGGREGATE_FILE_NAME } from '@project/aggregate';
import { exportAggregate } from '../../src/export/export-aggregate';
import { inTemporaryDirectory } from './temporary-directory';

/**
 * The PostgreSQL restart proof's Export check, through the TypeScript
 * repository and Export. The SQLite proof checks through the Rust CLI instead
 * (`test/support/restart-proof-cli.ts`), and so loads none of this; #795 moves
 * the PostgreSQL proof there too.
 */

export async function expectRestartProofExport(
  repository: SpaceRepository,
  expected: SpaceSnapshot,
): Promise<void> {
  await inTemporaryDirectory('infinity-cube-restart-proof-export-', async (directory) => {
    await expect(exportAggregate(repository, directory)).resolves.toMatchObject({
      kind: 'exported',
    });
    const aggregateFile: unknown = JSON.parse(
      await readFile(join(directory, AGGREGATE_FILE_NAME), 'utf8'),
    );
    expect(aggregateFile).toEqual({ version: 1, metaSpaceId: expected.id });
    const spaceFile: unknown = JSON.parse(
      await readFile(join(directory, expected.id, 'space.json'), 'utf8'),
    );
    expect(spaceFile).toEqual({ id: expected.id, ...expected.document });
    await expect(repository.loadSpace(expected.id)).resolves.toMatchObject({
      revision: 2n,
      exportedRevision: 2n,
    });
  });
}
