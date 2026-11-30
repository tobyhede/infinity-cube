import {
  RESOURCE_TITLE_REQUIRED,
  resourceDocumentSchema,
  uuidSchema,
  type ResourceDocument,
  type ResourceId,
} from '@project/core';
import { describeAuthoringRefusal } from './authoring-refusal';
import type { AuthoringCompletion } from './space-authoring';

interface TitleResource {
  readonly id: ResourceId;
  readonly document: ResourceDocument;
}

type TitleCompletion =
  | { readonly kind: 'invalid'; readonly message: string }
  | {
      readonly kind: 'complete';
      readonly completion: Extract<AuthoringCompletion, { readonly kind: 'edited-resource' }>;
    };

const MISSING_RESOURCE: TitleCompletion = {
  kind: 'invalid',
  message: 'This Resource is no longer available.',
};

export function titleCompletion(
  resourceIdInput: string,
  title: string,
  resources: readonly TitleResource[],
): TitleCompletion {
  const resourceId = uuidSchema.safeParse(resourceIdInput);
  if (!resourceId.success) return MISSING_RESOURCE;
  const stored = resources.find((resource) => resource.id === resourceId.data);
  if (stored === undefined) return MISSING_RESOURCE;
  // The schema normalizes the original draft and supplies the refusal code.
  const parsed = resourceDocumentSchema.safeParse({ ...stored.document, title });
  if (!parsed.success) {
    const titleRequired = parsed.error.issues.some(
      (issue) => issue.code === 'custom' && issue.params?.['code'] === RESOURCE_TITLE_REQUIRED,
    );
    return {
      kind: 'invalid',
      message: titleRequired
        ? describeAuthoringRefusal({ code: RESOURCE_TITLE_REQUIRED })
        : (parsed.error.issues[0]?.message ?? 'The Resource title is invalid.'),
    };
  }
  return {
    kind: 'complete',
    completion: { kind: 'edited-resource', resourceId: resourceId.data, document: parsed.data },
  };
}
