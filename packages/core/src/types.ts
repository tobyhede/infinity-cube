import type { z } from 'zod';
import type {
  resourceBorderSchema,
  resourcePlacementSchema,
  resourceShapeSchema,
  importSpaceFileSchema,
  importSpaceSchema,
  mapPositionSchema,
  mapSchema,
  positionedMapSchema,
  graphEdgeSchema,
  graphHeadShapeSchema,
  graphSchema,
  spaceFileSchema,
  spaceDocumentSchema,
  spaceSnapshotSchema,
  aggregateFileSchema,
  uuidSchema,
} from './schema';

/** Domain types are derived from the Zod schemas so they can never drift apart. */

import type { Resource } from './plugin-modules';

export type { Resource, ResourceDocument, ResourceFileDocument } from './plugin-modules';
export type UUID = z.infer<typeof uuidSchema>;
export type SpaceDocument = z.infer<typeof spaceDocumentSchema>;
export type SpaceSnapshot = z.infer<typeof spaceSnapshotSchema>;
/** `aggregate.json` — what a canonical aggregate directory declares about itself. */
export type AggregateFile = z.infer<typeof aggregateFileSchema>;
export type ImportSpaceFile = z.infer<typeof importSpaceFileSchema>;
export type ImportSpace = z.infer<typeof importSpaceSchema>;

/**
 * One `{ from, to }` connection a graph is made of (ADR 0032). The authored
 * element — distinct from `@project/graph`'s `GraphRenderEdge`, which is this plus the
 * handles it attaches to, and from `LayoutStrategyEdge`, which is that without the
 * Graph it is tagged with. None of the three carries geometry: a strategy arranges
 * the Resources and answers nothing at all for an Edge (ADR 0086).
 */
export type GraphEdge = z.infer<typeof graphEdgeSchema>;
export type Graph = z.infer<typeof graphSchema>;
/** One of the four shapes a Graph's Edges draw at their heads (ADR 0105). */
export type GraphHeadShape = z.infer<typeof graphHeadShapeSchema>;
export type MapPosition = z.infer<typeof mapPositionSchema>;
export type ResourceBorder = Readonly<z.infer<typeof resourceBorderSchema>>;
export type ResourceBorderWidth = ResourceBorder['width'];
export type ResourceBorderStyle = ResourceBorder['style'];
export type ResourceBorderOpacity = ResourceBorder['opacity'];
export type ResourcePlacement = z.infer<typeof resourcePlacementSchema>;
/** One of the four outlines an Ur Resource is drawn in on a Map, Open or Closed. */
export type ResourceShape = z.infer<typeof resourceShapeSchema>;
export type PositionedMap = z.infer<typeof positionedMapSchema>;

/**
 * A **Map**: the authored resource-to-position map a space carries (ADR 0014).
 * It is data, not behaviour — what arranges Resources is a
 * `LayoutStrategy` in `@project/graph`, and `positionedStrategy` is the one that
 * reads this. Only authored maps exist as values; an automatic strategy has
 * no Map behind it (ADR 0079).
 */
export type Map = z.infer<typeof mapSchema>;

export type ResourceId = Resource['id'];
export type GraphId = Graph['id'];
export type MapId = Map['id'];

/**
 * The on-disk shape of a space — what `loadSpace` reads and what a writer emits
 * (ADR 0010). Distinct from a `Space`, which is the indexed, reference-checked
 * value `loadSpace` produces: serializing goes back to *this*, because the Space
 * is derived and reconstructing a file from it would mean un-deriving.
 */
export type SpaceFile = z.infer<typeof spaceFileSchema>;
