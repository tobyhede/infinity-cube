import { EMPTY_ASSET_REF, uuidSchema, type Resource } from '@project/core';
import { describe, expect, it } from 'vitest';
import { membershipMarks, resourcesList } from '../src/resources-list';

const first: Resource = {
  id: uuidSchema.parse('00000000-0000-4000-8000-000000000001'),
  title: 'Same\nA later line',
  kind: 'markdown',
  content: { url: EMPTY_ASSET_REF },
};
const second: Resource = {
  ...first,
  id: uuidSchema.parse('00000000-0000-4000-8000-000000000002'),
  title: 'Same',
};
const space = { id: uuidSchema.parse('00000000-0000-4000-8000-000000000003'), title: 'Same' };
const source = {
  resources: [first, second],
  spaces: [space],
  titleById: new Map(),
  spaceTitles: new Map(),
};

describe('Resources list', () => {
  it('sorts by name and leaves equal names in source order', () => {
    const list = resourcesList({ ...source, shown: ['markdown', 'spaces'], needle: '' });
    expect(list.visible.map((row) => row.key)).toEqual([first.id, second.id, space.id]);
    expect(list.visible.map((row) => row.name)).toEqual(['Same', 'Same', 'Same']);
  });

  it('searches full Titles and counts a matching kind even with its filter off', () => {
    const list = resourcesList({ ...source, shown: ['spaces'], needle: 'later line' });
    expect(list.visible).toEqual([]);
    expect(list.countOf('markdown')).toBe(1);
    expect(list.countOf('spaces')).toBe(0);
  });
});

describe('membership marks', () => {
  it('shows all marks at the limit and counts only the overflow', () => {
    expect(membershipMarks([], 3)).toEqual({ shown: [], hidden: null });
    expect(membershipMarks([1, 2, 3], 3)).toEqual({ shown: [1, 2, 3], hidden: null });
    expect(membershipMarks([1, 2, 3, 4, 5], 3)).toEqual({ shown: [1, 2, 3], hidden: 2 });
  });
});
