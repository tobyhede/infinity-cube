import { fileURLToPath } from 'node:url';
import { layOutAsAggregate, type DevelopmentStore } from '../../packages/app/development-host';
import { TRACKED_FIXTURE } from '../../packages/app/rust-host';

/** A development script: the port its Vite host takes, strictly, and what its Rust host serves. */
export interface DevelopmentScript {
  readonly port: number;
  readonly store: DevelopmentStore;
}

/** The Space `pnpm roadmap:space` generates, which `pnpm dev:roadmap` runs first. */
const ROADMAP_SPACE = fileURLToPath(
  new URL('../../.scratch/v1-release/roadmap-space', import.meta.url),
);

/**
 * The `pnpm dev*` scripts, by the name `scripts/dev.ts` takes: `postgres` is
 * `pnpm dev`, and each other is `pnpm dev:<name>`.
 */
export const DEVELOPMENT_SCRIPTS = {
  // `infinity-cube migrate` is the operator's to run against their own database.
  postgres: { port: 5173, store: { kind: 'database', store: 'postgres', migrate: false } },
  new: { port: 5174, store: { kind: 'init' } },
  fixture: { port: 5175, store: { kind: 'copy', from: TRACKED_FIXTURE } },
  roadmap: { port: 5176, store: { kind: 'copy', from: ROADMAP_SPACE, amend: layOutAsAggregate } },
  sqlite: { port: 5177, store: { kind: 'database', store: 'sqlite', migrate: true } },
} as const satisfies Readonly<Record<string, DevelopmentScript>>;

export type DevelopmentScriptName = keyof typeof DEVELOPMENT_SCRIPTS;

export const isDevelopmentScriptName = (name: string): name is DevelopmentScriptName =>
  Object.hasOwn(DEVELOPMENT_SCRIPTS, name);
