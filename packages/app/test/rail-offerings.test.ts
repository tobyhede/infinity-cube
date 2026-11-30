import { EMPTY_ASSET_REF, uuidSchema, type Resource } from '@project/core';
import { describe, expect, it } from 'vitest';
import { railOfferings } from '../src/rail-offerings';

const resource: Resource = {
  id: uuidSchema.parse('00000000-0000-4000-8000-000000000001'),
  kind: 'markdown',
  title: 'Resource',
  content: { url: EMPTY_ASSET_REF },
};
const always = { kind: 'always', label: 'Always' };
const creations = [
  always,
  { kind: 'never', label: 'Never', accepts: () => false },
  { kind: 'markdown', label: 'Markdown', accepts: ({ kind }: Resource) => kind === 'markdown' },
];

describe('rail creation offers', () => {
  it('omits creation entirely when Add Resource is unavailable', () => {
    expect(railOfferings(resource, false, creations)).toBeNull();
  });

  it('keeps accepted options in order', () => {
    expect(railOfferings(resource, true, creations)).toEqual([
      always,
      { kind: 'markdown', label: 'Markdown' },
    ]);
  });
});
