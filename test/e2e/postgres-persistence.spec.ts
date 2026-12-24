import { test, type BrowserContext } from '@playwright/test';
import { newUuid } from '@project/core';
import {
  dragResourceAndCapturePosition,
  enableResourceBorder,
  expectResourceBorderEnabled,
  expectResourceRestoredAt,
  openStoredSpace,
  restartProofFixture,
} from '../support/restart-proof';
import { expectRestartProofCliExport, seedRestartProofStore } from '../support/restart-proof-cli';
import {
  RESTART_PROOF_HOST_VARIABLE,
  restartProofHostFromEnvironment,
  startCommandHost,
  type StartedRestartProofHost,
} from '../support/restart-proof-host';
import { runWithCleanup } from '../support/run-with-cleanup';

// The Rust CLI's `serve --store postgres` unless `INFINITY_CUBE_RESTART_PROOF_HOST`
// names another command (`test/support/restart-proof-host.ts`), so the same
// proof runs against another build of the host over the same database.
const host = restartProofHostFromEnvironment(process.env[RESTART_PROOF_HOST_VARIABLE], 'postgres');

// Kill any host or CLI process still running after the test, including a
// process spawned before startup failed to return a host handle.
const spawnedProcesses: (() => void)[] = [];
test.afterEach(() => {
  for (const kill of spawnedProcesses.splice(0)) kill();
});

const onSpawn = (kill: () => void): void => {
  spawnedProcesses.push(kill);
};

const startHost = (): Promise<StartedRestartProofHost> => startCommandHost(host, { onSpawn });

test('a PostgreSQL-backed edit survives a fresh host', async ({ browser }) => {
  // The database `DATABASE_URL` names, as the job (or a developer's own
  // export) provides it — already migrated, by `infinity-cube migrate --store
  // postgres`. The proof reaches it only through the Rust CLI
  // (`test/support/restart-proof-cli.ts`). With the variable unset, the CLI
  // takes it from the nearest `.env` at or above where it runs
  // (`database_url` in `crates/cli/src/serve.rs`), so the database named
  // there is the one the proof replaces. A refused Import fails the proof
  // with the CLI's output.
  const spaceId = newUuid();
  const resourceId = newUuid();
  const mapId = newUuid();
  const otherMapId = newUuid();
  const graphId = newUuid();
  const otherGraphId = newUuid();
  const title = `HTTP restart ${spaceId}`;
  const fixtureInput = { spaceId, resourceId, mapId, otherMapId, graphId, otherGraphId, title };
  let firstHost: StartedRestartProofHost | undefined;
  let secondHost: StartedRestartProofHost | undefined;
  let firstContext: BrowserContext | undefined;
  let secondContext: BrowserContext | undefined;

  const proof = async (): Promise<void> => {
    // `import --dangerous-replace` replaces whatever the database holds, so a
    // database an earlier or interrupted run, or a developer, left an
    // aggregate in starts from this fixture alone, and no clear runs before
    // it or after the proof. Safe because `workers: 1` and one test mean
    // nothing else holds this `DATABASE_URL`. It exits before either host
    // connects.
    //
    // The Map is part of the fixture, and has to be. A mapless Space is
    // initialized on its first working load (ADR 0079), and that initialization
    // mints an *empty* Map. The fixture's Resource would then belong to the
    // Space and to no Map, so the canvas would draw nothing and the drag below
    // would wait out the timeout with the Resource sitting in the Resources
    // list. Placing the Resource here also keeps this test about durability
    // alone: initialization is a write, and an unasked-for write is one more
    // revision between the drag and the revision this asserts.
    //
    // This Space is Meta, and the Aggregate directory the seed writes says so
    // rather than leaving it inferred (ADR 0078).
    await seedRestartProofStore('postgres', restartProofFixture(fixtureInput), { onSpawn });

    const first = await startHost();
    firstHost = first;
    const openedFirst = await openStoredSpace(browser, first.baseURL, spaceId, title);
    firstContext = openedFirst.context;
    const durablePosition = await dragResourceAndCapturePosition(
      openedFirst.page,
      'Restart resource',
      0,
      220,
      '1',
    );
    await enableResourceBorder(openedFirst.page, 'Restart resource');

    await firstContext.close();
    firstContext = undefined;
    // Cleared before it is stopped, so a stop that fails is not tried again
    // below on a host that has already exited. A host started by command has
    // exited, its process gone, before `stop` answers
    // (`test/unit/restart-proof-host.test.ts`, "serves at the port it
    // announced ... and stops on SIGINT").
    firstHost = undefined;
    await first.stop();

    // The two hosts run in sequence, never together. The second host showing
    // revision 2 is what proves the first stored both Edits.
    const second = await startHost();
    secondHost = second;
    const openedSecond = await openStoredSpace(browser, second.baseURL, spaceId, title);
    secondContext = openedSecond.context;
    await expectResourceRestoredAt(openedSecond.page, 'Restart resource', durablePosition, '2');
    await expectResourceBorderEnabled(openedSecond.page, 'Restart resource');

    await secondContext.close();
    secondContext = undefined;
    secondHost = undefined;
    await second.stop();

    await expectRestartProofCliExport(
      'postgres',
      restartProofFixture(fixtureInput, durablePosition, true),
      2,
      { onSpawn },
    );
  };

  // Every step runs whatever failed before it, and the failure reported is the
  // proof's own or else the first step's (`test/support/run-with-cleanup.ts`):
  // a host that fails to stop does not hide why the proof failed.
  await runWithCleanup(proof, [
    async () => {
      await secondContext?.close();
    },
    async () => {
      await firstContext?.close();
    },
    async () => {
      await secondHost?.stop();
    },
    async () => {
      await firstHost?.stop();
    },
  ]);
});
