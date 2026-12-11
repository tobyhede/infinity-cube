import { useRef } from 'react';
import { PluginResource } from '@project/ui';
import type { ResourceFrameStyle } from './CanvasResourceSpecimen';
import { useMarkdownStoryHost } from './markdown-story-host';

/**
 * A selected, Open Markdown Resource drawn by its plugin through the Map
 * surface's host (ADR 0142), with its own host, its Edit on the rail, and a
 * group named `<title> on the canvas` that an ended edit returns focus to.
 * Render it inside a `EditorDrawerScene` and its edit opens in that Editor Drawer.
 */
export function EditedMarkdownResource({
  resourceId,
  title,
  text,
  graphColor,
  frame,
}: {
  readonly resourceId: string;
  readonly title: string;
  readonly text: string;
  readonly graphColor: string;
  readonly frame: ResourceFrameStyle;
}) {
  const { content, mapContent, operations } = useMarkdownStoryHost(text);
  const group = useRef<HTMLDivElement>(null);
  return (
    <div role="group" aria-label={`${title} on the canvas`} tabIndex={-1} ref={group} style={frame}>
      <PluginResource
        resourceId={resourceId}
        kind="markdown"
        title={{ title, readOnly: true, onReturnFocus: () => group.current?.focus() }}
        content={content}
        mapContent={mapContent}
        outline="rectangle"
        state="selected"
        graphColor={graphColor}
        readOnly={false}
        operations={operations}
      />
    </div>
  );
}
