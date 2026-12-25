import {
  startDevelopmentHost,
  type DevelopmentHost,
  type DevelopmentHostOptions,
  type DevelopmentStore,
} from '../../packages/app/development-host';

const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/**
 * Run a development script's hosts until this process is signalled or the Rust
 * host ends (Storage ST-133). This owns the process: its signals and its exit.
 *
 * A signal after the first is ignored, since pnpm forwards the one a terminal
 * has already sent this process, and each half of the stop, Vite's and the Rust
 * host's, has a deadline of its own. An exit before the hosts have started, or
 * part-way through a stop, still kills the Rust process and removes its
 * directory (`packages/app/rust-host.ts`).
 */
export const runScript = async (
  store: DevelopmentStore,
  options: Omit<DevelopmentHostOptions, 'onStderr'>,
): Promise<void> => {
  // A closed terminal makes a write fail, and the unhandled stream error would
  // end the process before the stop is through.
  for (const stream of [process.stdout, process.stderr]) stream.on('error', () => undefined);

  let host: DevelopmentHost | undefined;
  let stopping = false;
  const stop = async (exitCode: number): Promise<void> => {
    if (stopping) return;
    stopping = true;
    try {
      await host?.stop();
    } catch (error) {
      // The Rust host ending unasked is already the failure being reported.
      if (exitCode === 0) console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    }
    process.exit(exitCode);
  };
  const onSignal = (): void => void stop(0);
  for (const signal of STOP_SIGNALS) process.on(signal, onSignal);

  try {
    host = await startDevelopmentHost(store, {
      ...options,
      onStderr: (text) => process.stderr.write(text),
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
  // Vite answers SIGTERM, and outside CI standard input ending, by closing its
  // servers and exiting the process, which would kill the Rust host rather than
  // stop it. Closing the server takes those listeners off, but not while Vite
  // restarts, when they are the new server's too. Vite adds them again only if
  // every server has closed first, so a stop just as a restart begins can still
  // leave one, which only a further signal would meet. Held by
  // `test/unit/development-scripts.test.ts` ("goes on when its standard
  // input ends, and still stops on a signal", "stops on a signal while Vite
  // restarts, rather than leaving Vite to exit first").
  process.removeAllListeners('SIGTERM');
  process.on('SIGTERM', onSignal);
  process.stdin.removeAllListeners('end');

  const { server, rustExited } = host;
  void rustExited.then((code) => {
    if (stopping) return;
    console.error(`The Rust host stopped by itself (exit ${String(code)}).`);
    void stop(1);
  });

  // After the Rust host's own address, which serves no application from source.
  console.log('\nInfinityCube, with hot reload:');
  server.printUrls();
  server.bindCLIShortcuts({
    print: true,
    customShortcuts: [{ key: 'q', description: 'quit', action: () => stop(0) }],
  });
};
