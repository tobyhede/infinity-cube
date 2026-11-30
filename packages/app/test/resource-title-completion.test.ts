import { newEmptyResourceDocument, uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { titleCompletion } from '../src/resource-title-completion';

const id = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const document = newEmptyResourceDocument('Old title');

describe('Resource Title completion', () => {
  it('does not complete a Title for an invalid or missing Resource Id', () => {
    const missing = { kind: 'invalid', message: 'This Resource is no longer available.' };
    expect(titleCompletion('invalid', 'New title', [{ id, document }])).toEqual(missing);
    expect(titleCompletion(id, 'New title', [])).toEqual(missing);
  });

  it('preserves the Resource document and changes the Title through the schema', () => {
    expect(titleCompletion(id, 'New title\nQualification', [{ id, document }])).toEqual({
      kind: 'complete',
      completion: {
        kind: 'edited-resource',
        resourceId: id,
        document: { ...document, title: 'New title\nQualification' },
      },
    });
    expect(titleCompletion(id, ' ', [{ id, document }]).kind).toBe('invalid');
  });
});
