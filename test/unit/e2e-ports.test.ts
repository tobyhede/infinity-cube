import { describe, expect, it } from 'vitest';
import {
  E2E_PORT_BASE,
  MOUNT_E2E_PORT,
  workerScopedViteCacheDir,
} from '../../packages/app/e2e/projects';
import { DEVELOPMENT_SCRIPTS } from '../../scripts/dev/scripts';

/**
 * Both suites bind under `strictPort`, so an overlap is a hard host failure that
 * blames startup rather than the collision. The default suite's range is
 * open-ended — `E2E_PORT_BASE + workerIndex` for whatever worker count
 * Playwright picks, which `--workers` can raise at will — so the only durable
 * separation is for the mount project's fixed port to sit below the base where no
 * non-negative index can reach it.
 */

/**
 * The ports a developer's own runs hold, read out of the scripts rather than
 * restated beside them: a script given a port a suite uses fails here first,
 * rather than as a `strictPort` failure in someone's terminal.
 */
const developerPorts = (): number[] =>
  Object.values(DEVELOPMENT_SCRIPTS)
    .map(({ port }) => port)
    .sort((left, right) => left - right);

describe('E2E host ports', () => {
  it('puts the mount project’s host out of every worker index reach', () => {
    expect(MOUNT_E2E_PORT).toBeLessThan(E2E_PORT_BASE);
  });

  it('keeps both suites clear of the ports a developer runs by hand', () => {
    const reserved = developerPorts();

    // Each script keeps its own port, so any of them can run beside another.
    expect(reserved).toEqual([5173, 5174, 5175, 5176, 5177]);

    for (const port of reserved) {
      expect(MOUNT_E2E_PORT, `mount host clear of ${port}`).not.toBe(port);
      expect(E2E_PORT_BASE, `default suite above ${port}`).toBeGreaterThan(port);
    }
  });
});

describe('E2E Vite dependency cache', () => {
  it('gives concurrent Playwright workers different optimizer caches', () => {
    expect(workerScopedViteCacheDir('/app', 0)).not.toBe(workerScopedViteCacheDir('/app', 1));
  });

  it('lets sequential hosts in one worker reuse their optimizer cache', () => {
    expect(workerScopedViteCacheDir('/app', 2)).toBe(workerScopedViteCacheDir('/app', 2));
  });
});
