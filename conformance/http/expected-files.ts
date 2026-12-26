import { join } from 'node:path';
import type { UUID } from '@project/core';
import type { FileTree } from './fixture';

/**
 * The files a directory should hold after a host has written an Edit to it,
 * stated rather than computed by an Export: the fixture is already in Export's
 * canonical form, so renaming a Space changes its `space.json`'s Title line and
 * no other byte.
 */

/** `base` once an Edit has renamed the Space `spaceId` to `title`. */
export const withSpaceRenamed = (base: FileTree, spaceId: UUID, title: string): FileTree => {
  const name = join(spaceId, 'space.json');
  const text = base.get(name)?.toString('utf8') ?? '';
  // Two spaces of indent: the Space's own Title, never a Map's or a Graph's.
  const renamed = text.replace(/^ {2}"title": ".*"/m, `  "title": ${JSON.stringify(title)}`);
  if (renamed === text) throw new Error(`${name} holds no Title to rename`);
  return new Map([...base, [name, Buffer.from(renamed)]]);
};

/**
 * The `space.json` of a Space whose first working read initialized it (MG-74),
 * with the ids that read minted numbered in the order they appear.
 */
export const initializedSpaceFile = (spaceId: UUID, title: string): Buffer =>
  Buffer.from(`{
  "version": 1,
  "id": "${spaceId}",
  "title": ${JSON.stringify(title)},
  "maps": [
    {
      "id": "minted-0",
      "title": "Map 1",
      "kind": "positioned",
      "positions": {},
      "graphs": [
        {
          "id": "minted-1",
          "title": "Graph 1",
          "color": "#1f77b4",
          "headShape": "arrow",
          "edges": []
        }
      ],
      "activeGraph": "minted-1"
    }
  ],
  "defaultMap": "minted-0"
}
`);
