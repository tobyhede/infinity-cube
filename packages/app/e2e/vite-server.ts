import { fileURLToPath } from 'node:url';
import { createServer, type InlineConfig, type ViteDevServer } from 'vite';
import { E2E_PORT_BASE, NEW_SPACE_PROJECT, workerScopedViteCacheDir } from './projects';

const configFile = fileURLToPath(new URL('../vite.config.ts', import.meta.url));
const appRoot = fileURLToPath(new URL('..', import.meta.url));

type ViteServerFactory = (config: InlineConfig) => Promise<ViteDevServer>;

/**
 * Start one test's Vite host with mutable optimizer state scoped to its worker.
 * The factory parameter is the Node boundary: tests capture the exact options
 * handed to Vite without booting a socket or replacing Vite globally.
 */
export function createE2eViteServer(
  projectName: string,
  workerIndex: number,
  factory: ViteServerFactory = createServer,
): Promise<ViteDevServer> {
  return factory({
    root: appRoot,
    cacheDir: workerScopedViteCacheDir(appRoot, workerIndex),
    configFile,
    mode: projectName === NEW_SPACE_PROJECT ? 'e2e-empty' : 'e2e-fixture',
    // Away from the ports the `dev:*` scripts hold (5173–5175), and above
    // `POSTGRES_E2E_PORT` so no worker index can reach the opt-in suite's fixed
    // host. `strictPort` makes an overlap a startup failure that names the cause.
    server: {
      host: '127.0.0.1',
      port: E2E_PORT_BASE + workerIndex,
      strictPort: true,
    },
  });
}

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
