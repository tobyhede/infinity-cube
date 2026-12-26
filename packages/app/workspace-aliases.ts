import { fileURLToPath } from 'node:url';
import { PLUGIN_DOMAIN_SPECIFIER, pluginReplacement } from './plugin-specifiers';

/** One alias entry, in the array form Vite accepts when an entry is a pattern. */
export interface WorkspaceAlias {
  readonly find: string | RegExp;
  readonly replacement: string;
}

/**
 * The workspace packages every build of the browser application reaches by
 * source path, whichever package's module names them.
 *
 * Paths anchor on this module, not the working directory, which is the app
 * package only for a filtered script.
 */
export const workspaceAliases = (): WorkspaceAlias[] => {
  const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
  return [
    { find: '@project/aggregate', replacement: here('../aggregate/src/index.ts') },
    { find: '@project/core', replacement: here('../core/src/index.ts') },
    { find: '@project/graph', replacement: here('../graph/src/index.ts') },
    { find: '@project/http', replacement: here('../http/src/index.ts') },
    { find: '@project/persistence', replacement: here('../persistence/src/index.ts') },
    { find: '@project/plugins/domain', replacement: here('../plugins/src/domain.ts') },
    { find: PLUGIN_DOMAIN_SPECIFIER, replacement: pluginReplacement(here('../'), 'domain') },
    {
      find: '@project/resource-api/domain',
      replacement: here('../resource-api/src/domain/index.ts'),
    },
  ];
};
