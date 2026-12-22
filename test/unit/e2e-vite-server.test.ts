import { createServer as createHttpServer } from 'node:http';
import { createSecureServer } from 'node:http2';
import { describe, expect, it } from 'vitest';
import type { InlineConfig } from 'vite';
import { E2E_PORT_BASE } from '../../packages/app/e2e/projects';
import { e2eViteConfig, keepIdleSocketsOpen } from '../../packages/app/e2e/vite-server';

const pluginNames = (config: InlineConfig): string[] =>
  (config.plugins ?? [])
    .flat(3)
    .flatMap((plugin) =>
      plugin instanceof Object && !(plugin instanceof Promise) && 'name' in plugin
        ? [plugin.name]
        : [],
    );

describe('E2E Vite host startup', () => {
  it('hands concurrent workers different dependency optimizer caches', () => {
    const first = e2eViteConfig(4100, 0);
    const second = e2eViteConfig(4101, 1);

    expect(first.cacheDir).toBeTypeOf('string');
    expect(second.cacheDir).toBeTypeOf('string');
    expect(first.cacheDir).not.toBe(second.cacheDir);
  });

  it('hosts no TypeScript HTTP application, passing server requests to the Rust host instead', () => {
    const config = e2eViteConfig(4100, 0);

    // No config file, whose `space-http-persistence` plugin would load the
    // TypeScript runtime in the Vite process.
    expect(config.configFile).toBe(false);
    expect(pluginNames(config)).toContain('rust-host-proxy');
    expect(pluginNames(config)).not.toContain('space-http-persistence');
  });

  it('keeps each worker on its own strict Vite port', () => {
    expect(
      [e2eViteConfig(4100, 0), e2eViteConfig(4101, 3)].map(({ server }) => [
        server?.port,
        server?.strictPort,
      ]),
    ).toEqual([
      [E2E_PORT_BASE, true],
      [E2E_PORT_BASE + 3, true],
    ]);
  });

  it('turns off the idle keep-alive timeout on an HTTP/1 host', () => {
    const httpServer = createHttpServer();

    keepIdleSocketsOpen({ httpServer });

    expect(httpServer.keepAliveTimeout).toBe(0);
  });

  it('refuses a host with no HTTP server to configure', () => {
    expect(() => keepIdleSocketsOpen({ httpServer: null })).toThrow(/keep-alive/);
  });

  it('refuses an HTTP/2 host, which has no keep-alive timeout to set', () => {
    expect(() => keepIdleSocketsOpen({ httpServer: createSecureServer() })).toThrow(/keep-alive/);
  });
});
