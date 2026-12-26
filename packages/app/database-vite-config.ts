import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { InlineConfig, UserConfig } from 'vite';
import { spaceHttpPlugin, type FetchApplication } from './vite-space-http-plugin';
import { rustHostProxyPlugin } from './vite-rust-host-proxy';
import { workspaceAliases } from './workspace-aliases';

const repositoryFile = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/**
 * The browser application behind the TypeScript PostgreSQL host, for `pnpm
 * build` and `pnpm preview`. No development script uses it: they run
 * {@link rustHostViteConfig} (`development-host.ts`).
 */
export const postgresViteConfig = (): UserConfig => ({
  resolve: { alias: workspaceAliases() },
  plugins: [
    react(),
    tailwindcss(),
    spaceHttpPlugin({
      developmentModule: repositoryFile('../../src/http/postgres-http-runtime.ts'),
      previewModule: repositoryFile('./dist-http/postgres-http-runtime.js'),
    }),
  ],
});

/**
 * The development server a run serves its application through (ADR 0117).
 *
 * Inline rather than loaded from a config file, because the application is
 * composed in the launcher's own process and must stay reachable there: the
 * launcher stops it, flushing what it has not written, before it exits.
 * Its own dependency cache keeps a run from contending with a contributor's
 * `pnpm dev` over the default one.
 */
export const runViteConfig = (application: FetchApplication): InlineConfig => ({
  configFile: false,
  root: repositoryFile('.'),
  cacheDir: repositoryFile('./node_modules/.vite-run'),
  logLevel: 'warn',
  resolve: { alias: workspaceAliases() },
  plugins: [react(), tailwindcss(), spaceHttpPlugin({ application })],
});

/**
 * The browser application's configuration in front of an `infinity-cube`
 * process listening on `127.0.0.1:<port>`: Vite serves the application from
 * source, and every request the server answers goes to that process
 * (`vite-rust-host-proxy.ts`). No TypeScript server code loads. It loads no
 * database either: it lives here because this module is the one shared owner
 * of every Vite config that spends `workspaceAliases`, as
 * `test/unit/current-domain-vocabulary.test.ts` records.
 */
export const rustHostViteConfig = (port: number): UserConfig => ({
  resolve: { alias: workspaceAliases() },
  plugins: [react(), tailwindcss(), rustHostProxyPlugin(port)],
});
