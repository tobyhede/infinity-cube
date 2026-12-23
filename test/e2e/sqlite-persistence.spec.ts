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

// The Rust CLI's `serve --store sqlite` unless `INFINITY_CUBE_RESTART_PROOF_HOST`
// names another command (`test/support/restart-proof-host.ts`), so the same
// proof runs against another build of the host over the same file.
const host = restartProofHostFromEnvironment(process.env[RESTART_PROOF_HOST_VARIABLE], 'sqlite');

// Every host and CLI process this test has spawned, killed after it however it
// ended. A test that times out while a host starts, or while an `import` or
// `export` runs, never learns of that process from the step that spawned it,
// and its own cleanup may never run, but Playwright still runs `afterEach`;
// killing a process that has already exited does nothing.
const spawnedProcesses: (() => void)[] = [];
test.afterEach(() => {
  for (const kill of spawnedProcesses.splice(0)) kill();
});

const onSpawn = (kill: () => void): void => {
  spawnedProcesses.push(kill);
};

const startHost = (): Promise<StartedRestartProofHost> => startCommandHost(host, { onSpawn });

test('a SQLite-backed edit survives a fresh host', async ({ browser }) => {
  // The file `SQLITE_PATH` names, as the job (or a developer's own export)
  // provides it — already migrated, by `test:integration:sqlite` in CI or by
  // `infinity-cube migrate --store sqlite` locally. The proof reaches it only
  // through the Rust CLI (`test/support/restart-proof-cli.ts`), which refuses
  // an unset, blank or missing path (`crates/cli/tests/import_export.rs` ›
  // `refuses_an_unset_or_blank_sqlite_path`,
  // `refuses_a_file_that_does_not_exist_and_creates_nothing`); a refused
  // Import fails the proof with the CLI's output.
  const spaceId = newUuid();
  const resourceId = newUuid();
  const mapId = newUuid();
  const otherMapId = newUuid();
  const graphId = newUuid();
  const otherGraphId = newUuid();
  const title = `SQLite restart ${spaceId}`;
  const fixtureInput = { spaceId, resourceId, mapId, otherMapId, graphId, otherGraphId, title };
  let firstHost: StartedRestartProofHost | undefined;
  let secondHost: StartedRestartProofHost | undefined;
  let firstContext: BrowserContext | undefined;
  let secondContext: BrowserContext | undefined;

  const proof = async (): Promise<void> => {
    // `import --dangerous-replace` replaces whatever the file holds, so a file
    // an earlier or interrupted run left a Space in starts from this fixture
    // alone, and no clear runs before it or after the proof. It exits before
    // either host opens the file, so the proof never has two writers on it.
    // The Map is part of the fixture, and has to be — see the matching
    // comment in `postgres-persistence.spec.ts`: a mapless Space's first
    // working load would mint an *empty* Map (ADR 0079), stranding the
    // fixture's Resource off every canvas.
    await seedRestartProofStore('sqlite', restartProofFixture(fixtureInput), { onSpawn });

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
    // below on a host that has already exited.
    firstHost = undefined;
    await first.stop();

    // The two hosts run in sequence, never together, and each has exited,
    // its process and its handle on the file gone, before `stop` answers
    // (`test/unit/restart-proof-host.test.ts`, "serves at the port it
    // announced ... and stops on SIGINT"). The second host showing revision 2
    // is what proves the first stored both Edits.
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
      'sqlite',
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
