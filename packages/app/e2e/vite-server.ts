import { fileURLToPath } from 'node:url';
import { createServer, type InlineConfig, type ViteDevServer } from 'vite';
import { rustHostViteConfig } from '../database-vite-config';
import { E2E_PORT_BASE, NEW_SPACE_PROJECT, workerScopedViteCacheDir } from './projects';
import { runWithCleanup } from './run-with-cleanup';
import { startE2eRustHost, TRACKED_FIXTURE, type E2eAggregate } from './rust-host';

const appRoot = fileURLToPath(new URL('..', import.meta.url));

/**
 * One test's Vite host configuration, in front of its own Rust host listening
 * on `rustPort`, with mutable optimizer state scoped to its worker. Vite
 * serves the application from source and passes every server request to the
 * Rust host; no TypeScript server code loads.
 */
export function e2eViteConfig(rustPort: number, workerIndex: number): InlineConfig {
  return {
    ...rustHostViteConfig(rustPort),
    configFile: false,
    root: appRoot,
    cacheDir: workerScopedViteCacheDir(appRoot, workerIndex),
    // Away from the ports the `dev:*` scripts hold (5173–5177), and above the
    // mount project's fixed port so no worker index can reach it. `strictPort`
    // makes an overlap a startup failure that names the cause.
    server: {
      host: '127.0.0.1',
      port: E2E_PORT_BASE + workerIndex,
      strictPort: true,
    },
  };
}

/** Start one test's Vite host as {@link e2eViteConfig} configures it. */
export const createE2eViteServer = (
  rustPort: number,
  workerIndex: number,
): Promise<ViteDevServer> => createServer(e2eViteConfig(rustPort, workerIndex));

/**
 * Keep idle keep-alive sockets open on a test host. Node closes an idle
 * keep-alive socket after 5 seconds, so a test that sends `page.request` calls
 * more than 5 seconds apart can reuse a socket as the server closes it, and the
 * call fails with ECONNRESET. Teardown relies on Vite's `close()` to destroy
 * the sockets this leaves open. Throws if the host has no HTTP/1 server, so the
 * setting cannot be skipped without notice.
 */
export function keepIdleSocketsOpen(server: Pick<ViteDevServer, 'httpServer'>): void {
  const { httpServer } = server;
  if (httpServer === null || !('keepAliveTimeout' in httpServer)) {
    throw new Error('The e2e Vite host has no HTTP/1 server whose keep-alive timeout can be set');
  }
  httpServer.keepAliveTimeout = 0;
}

/**
 * What a project's hosts run: the new-Space project a directory `init`
 * writes, and every other project a copy of the tracked fixture.
 */
export const e2eAggregateOf = (projectName: string): E2eAggregate =>
  projectName === NEW_SPACE_PROJECT ? { kind: 'init' } : { kind: 'copy', from: TRACKED_FIXTURE };

/**
 * Run `body` against one test's hosts: its own `infinity-cube` process over a
 * fresh directory holding `aggregate`, and a Vite host in front of it on the
 * worker's port. Afterwards, however `body` ended, Vite closes, the process
 * stops and its directory is removed.
 */
export const withE2eHost = async (
  aggregate: E2eAggregate,
  workerIndex: number,
  body: (server: ViteDevServer) => Promise<void>,
): Promise<void> => {
  const rust = await startE2eRustHost(aggregate);
  let server: ViteDevServer | undefined;
  await runWithCleanup(async () => {
    server = await createE2eViteServer(rust.port, workerIndex);
    keepIdleSocketsOpen(server);
    await server.listen();
    await body(server);
  }, [
    async () => {
      await server?.close();
    },
    rust.stop,
  ]);
};
