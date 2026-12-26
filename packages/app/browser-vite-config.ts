import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { UserConfig } from 'vite';
import { rustHostProxyPlugin } from './vite-rust-host-proxy';
import { workspaceAliases } from './workspace-aliases';

/** The browser application alone, as `vite build` writes it for the Rust host to serve. */
export const browserViteConfig = () =>
  ({
    resolve: { alias: workspaceAliases() },
    plugins: [react(), tailwindcss()],
  }) satisfies UserConfig;

/**
 * The browser application's configuration in front of an `infinity-cube`
 * process listening on `127.0.0.1:<port>`: Vite serves the application, and
 * every request the server answers goes to that process
 * (`vite-rust-host-proxy.ts`).
 */
export const rustHostViteConfig = (port: number): UserConfig => {
  const browser = browserViteConfig();
  return { ...browser, plugins: [...browser.plugins, rustHostProxyPlugin(port)] };
};
