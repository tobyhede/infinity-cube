/**
 * Runs `requirePinnedNode()` as this module loads.
 *
 * Every Vitest and Playwright config imports this module first, so a Node older
 * than `.node-version` fails here, by name, before any repository module the
 * config imports is evaluated. A module loads once per process, so a config
 * that imports another config still runs the check once in that process.
 */
import { requirePinnedNode } from './require-pinned-node';

requirePinnedNode();
