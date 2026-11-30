import {
  contentTarget,
  isMissingKind,
  spaceReferences,
  titleName,
  type Resource,
  type ResourceId,
  type ResourceKind,
  type UUID,
} from '@project/core';
import type { ResourcesPopoverSpace } from './resources-drag';

/**
 * A filter of the Resources list: a plugin's kind, every kind no plugin in
 * this build draws (`unavailable`), or the Meta Space's Spaces (`spaces`).
 */
export type ResourcesFilter = string;

/**
 * The filter a Resource is listed under: its kind's, or, for every kind no
 * plugin in this build draws, the one `unavailable` filter.
 */
const filterOfKind = (kind: ResourceKind): ResourcesFilter =>
  isMissingKind(kind) ? 'unavailable' : kind;

/**
 * The Resource's own Title plus the Title of whatever it refers to, so a reader who
 * recalls a Resource by its Target or its Space finds it.
 *
 * Whole Titles on both sides, and wider than what the row shows on purpose, the
 * way `ResourceSearchCombobox` filters on a whole Title and displays the name (ADR
 * 0083): an author's recall does not respect which line they typed a word on,
 * and a Resource findable here by a word from its subtitle and nowhere else reads as
 * broken search. A Space's own title is one line under that ADR, so there the
 * Title and the name are the same string.
 */
const searchableText = (
  resource: Resource,
  titleById: ReadonlyMap<ResourceId, string>,
  spaceTitleById: ReadonlyMap<UUID, string>,
): string => {
  // A Target's title is `''` for the intake-guaranteed-unreachable case a
  // Target does not resolve, the same convention `ResourceNode` draws (ADR 0009).
  const target = contentTarget(resource);
  return [
    resource.title,
    ...(target === undefined ? [] : [titleById.get(target) ?? '']),
    ...spaceReferences(resource).map((spaceId) => spaceTitleById.get(spaceId) ?? ''),
  ].join(' ');
};

interface ResourcesListInput {
  readonly resources: readonly Resource[];
  readonly spaces: readonly ResourcesPopoverSpace[];
  readonly titleById: ReadonlyMap<ResourceId, string>;
  readonly spaceTitles: ReadonlyMap<UUID, string>;
  readonly shown: readonly ResourcesFilter[];
  readonly needle: string;
}

type ResourceListRow =
  | { readonly kind: 'resource'; readonly resource: Resource }
  | { readonly kind: 'space'; readonly space: ResourcesPopoverSpace };

interface NamedResourceRow {
  readonly key: UUID;
  readonly name: string;
  readonly row: ResourceListRow;
}

interface ResourcesList {
  readonly countOf: (filter: ResourcesFilter) => number;
  readonly visible: readonly NamedResourceRow[];
}

export function resourcesList({
  resources,
  spaces,
  titleById,
  spaceTitles,
  shown,
  needle,
}: ResourcesListInput): ResourcesList {
  const counts = new Map<ResourcesFilter, number>();
  const visible: NamedResourceRow[] = [];
  const matched = (text: string): boolean => text.toLocaleLowerCase().includes(needle);
  const count = (filter: ResourcesFilter): void => {
    counts.set(filter, (counts.get(filter) ?? 0) + 1);
  };
  for (const resource of resources) {
    if (!matched(searchableText(resource, titleById, spaceTitles))) continue;
    const filter = filterOfKind(resource.kind);
    count(filter);
    if (shown.includes(filter)) {
      visible.push({
        key: resource.id,
        name: titleName(resource.title),
        row: { kind: 'resource', resource },
      });
    }
  }
  for (const space of spaces) {
    if (!matched(space.title)) continue;
    count('spaces');
    if (shown.includes('spaces')) {
      visible.push({ key: space.id, name: space.title, row: { kind: 'space', space } });
    }
  }
  // Stable sort keeps source order for equal names, with Resources before Spaces.
  visible.sort((left, right) => left.name.localeCompare(right.name));
  return { countOf: (filter) => counts.get(filter) ?? 0, visible };
}

interface MarkWindow<T> {
  readonly shown: readonly T[];
  readonly hidden: number | null;
}

export function membershipMarks<T>(items: readonly T[], limit: number): MarkWindow<T> {
  return {
    shown: items.slice(0, limit),
    hidden: items.length > limit ? items.length - limit : null,
  };
}
