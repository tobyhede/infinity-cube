/**
 * What `@project/graph` offers.
 *
 * The unit of curation is the module, not the name. A module reaches this index
 * when something outside the package calls into it, and then every type that
 * module exports comes with it — those types are the vocabulary of the calls
 * being made, nameable the moment a consumer wants a variable for one, which is
 * why `GridStrategyOptions` and `ResourceFileErrorKind` are
 * here with nothing importing them. Functions are named one at a time, and a
 * helper no consumer needs to write stays in its module. Usually it sits behind
 * an offered form that calls it — `graphResourceIds` calls `resourceIdsForGraphs`,
 * `graphStartResource` calls `graphEntryResources`.
 *
 * One module is absent whole for that reason and not by oversight.
 * `validate` runs inside `loadSpace`, which ADR 0010
 * makes the one intake — a caller never checks references itself, so it never
 * names the check, its input or its errors. `SpaceReferenceError` is the edge
 * worth knowing, and not because a union nobody narrows hides it: `loadSpace`
 * returns `SpaceError`, `SpaceError` names it, and `ResourceFileError` sits in that
 * same union and is offered. Reachability separates nothing; the module each
 * belongs to does. Narrowing `SpaceError` by `kind` still reaches the
 * branch — what a consumer cannot do is write the type's name.
 *
 * `test/unit/graph-package-surface.test.ts` holds this list and the module it
 * produces to the same set of names.
 */

export { parseResourceFiles, serializeResource } from './resource-file';
export type {
  DecodedResourceFile,
  ResourceFile,
  ResourceFileError,
  ResourceFileErrorKind,
  ParseResourceFilesResult,
} from './resource-file';

// The rule for "the same Edge twice in one Graph" (ADR 0032).
export { repeatedGraphEdges } from './graph-edges';

// The palette and the rule that picks from it. `graphColorDistance` stays in its
// module: it is the rule's measure, named by the module's own tests and by no
// caller, which asks `nextGraphColor` instead.
export {
  GRAPH_PALETTE,
  GRAPH_PALETTE_ENTRIES,
  graphColorsByGraphId,
  nextGraphColor,
} from './graph-color';

export { gridStrategy } from './grid';
export type { GridStrategyOptions } from './grid';

export { buildLayoutStrategyGraph } from './layout';
export type {
  LayoutStrategyResource,
  LayoutStrategyEdge,
  LayoutStrategyGraph,
  LayoutStrategy,
} from './layout';

// Content resolution and the Resources a Resource's content references; identity
// lookup is reached through `space.lookup`, which the Space carries.
export { referencedResources, resolveResourceContent } from './lookup';
export type { OwnedGraph, ResolvedMap, SpaceLookup } from './lookup';

export { initializeSpace, newGraph, newSpace } from './new-space';
export type { InitializeSpaceOptions, NewSpace } from './new-space';

// One name carrying both the branded map type and the module that builds it.
// Unpacking it would put `fromMap`, `equals` and `next` in this surface.
export { Placement } from './placement';

export { positionedStrategy } from './positioned';

// Code unit order, the one string order intake, Import and Export decide by.
export { compareOrdinal } from './ordinal';

// The rules over the references a kind declares (ADR 0128). Intake, the
// aggregate and `SnapshotEdit` ask them inside this package; the Space Resource
// lifecycle in `@project/persistence` asks the Space reference graph directly.
export { declaredSpaceReferences, releasedSpaces } from './declared-references';
export type {
  ReferencingSpace,
  ResourceReferenceProblem,
  SpaceReference,
  SpaceReferences,
} from './declared-references';

// Same shape as `Placement`: one name carrying both the operations and the
// module that builds them, offered with its outcome and refusal types since a
// caller has to write both down to handle what an operation answers.
export { SnapshotEdit, deletionReach, removalEdgeKeys, removalReach } from './snapshot-edits';
export type {
  DeletionReach,
  PlacementMode,
  SnapshotEditOutcome,
  SnapshotEditRefusal,
} from './snapshot-edits';

// `graphRenderEdgeId` is offered although no consumer *has* to name an Edge id:
// it mints the `<graphId>::<from>::<to>` format, and a second producer of it is
// the defect. A test outside this package that stands a projected Edge up by
// hand mints its id here rather than spelling the format out.
export { buildGraphRenderEdges, graphResourceIds, graphRenderEdgeId } from './graph-rendering';
export type { GraphRenderEdge } from './graph-rendering';

// `documentRefusal` is offered although `loadSpace` asks it on every caller's
// behalf: the file importer parses against import schemas that run ahead of
// intake, so it has to ask before they answer. It is offered *composed*, and
// the checks it composes stay private — a caller that could name them
// individually could take some and miss others, which is the defect. Its
// docblock is where that argument lives.
// `locateSnapshotIssue` is offered for the parsers that run ahead of intake on
// a stored snapshot — the commit decoder in `@project/persistence` and
// `identifySpace` in `@project/aggregate` — so their refusals are located by
// the rule intake locates its own by (ADR 0156).
export { documentRefusal, loadSpace, loadSpaceSnapshot, locateSnapshotIssue } from './space';

// Where a refusal is (ADR 0156): the `at` every refusal intake makes carries,
// and the rule a schema issue is located by, which the directory reader in
// `@project/aggregate` locates its own parse faults with.
export { fieldOf, located } from './intake-location';
export type { IntakeLocation } from './intake-location';
export type {
  LoadSpaceResult,
  LoadSpaceSnapshotResult,
  Space,
  SpaceError,
  WireSpaceError,
} from './space';

export { loadSpaceAggregate, refusedUnrootedSpaceIds } from './space-aggregate';
export type {
  LoadSpaceAggregateInput,
  LoadSpaceAggregateResult,
  SpaceAggregate,
  SpaceAggregateError,
  SpaceAggregateLookup,
} from './space-aggregate';

export { outgoingEdges, graphStartResource } from './traversal';

// The Presentation Notes Graph a presentation finds by title, and the notes it holds (ADR 0129).
export { presentationNotes } from './presentation-notes';
export type { PresentationNotes } from './presentation-notes';
