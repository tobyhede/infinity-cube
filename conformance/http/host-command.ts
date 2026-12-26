import { RUST_CLI } from '../../packages/app/rust-host';
import { hostCommandSchema, type HostCommand } from './host-process';

/**
 * The Rust CLI running the directory, the host this contract describes
 * (ADR 0202). It serves the suite's stand-in build, so the built-file cases
 * name its files and bytes; `mise run rust:conformance` also runs the suite on
 * the build the binary embeds. The suite starts the binary and never builds
 * it: `cargo build -p infinity-cube --locked` does.
 */
export const RUST_CLI_COMMAND: HostCommand = {
  name: 'Rust CLI',
  argv: [
    RUST_CLI,
    'run',
    '{directory}',
    '--port',
    '{port}',
    '--no-open',
    '--built',
    '{built}',
  ],
};

/**
 * The environment variable naming another host command, as JSON:
 * `{ "name", "argv", "cwd"?, "env"? }`, with the placeholders `README.md`
 * names. The suite then runs against that host instead.
 */
export const HOST_COMMAND_VARIABLE = 'INFINITY_CUBE_HTTP_CONFORMANCE_HOST';

/** The host command the environment names, or the Rust CLI. */
export const hostCommandFromEnvironment = (variable: string | undefined): HostCommand => {
  if (variable === undefined || variable === '') return RUST_CLI_COMMAND;
  let parsed: unknown;
  try {
    parsed = JSON.parse(variable);
  } catch {
    throw new Error(`${HOST_COMMAND_VARIABLE} is not valid JSON: ${variable}`);
  }
  return hostCommandSchema.parse(parsed);
};
