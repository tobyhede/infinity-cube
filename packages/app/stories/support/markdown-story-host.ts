import { useState } from 'react';
import type { JsonValue } from '@project/core';
import type { PluginCommits, PluginHostClaim, PluginOperations } from '@project/ui';
import { storeStoryText, storyText } from './story-assets';

/**
 * A story's own host for one Markdown Resource: its content and Map content
 * in state, every commit answered `completed`, and a Claim that hands the
 * plugin those same commits while it is held. Save stores its text in the
 * catalogue's asset store, the one store the host offers.
 */
export function useMarkdownStoryHost(initialText: string) {
  const [content, setContent] = useState<JsonValue>(() => ({ url: storyText(initialText) }));
  const [mapContent, setMapContent] = useState<JsonValue>({ open: true });
  const commits: PluginCommits = {
    content: (next) => {
      setContent(next);
      return Promise.resolve('completed');
    },
    map: (next) => {
      setMapContent(next);
      return Promise.resolve('completed');
    },
  };
  const claim = (): PluginHostClaim => ({
    release: () => true,
    exclusively: (work) => work(commits),
    unmount: () => undefined,
  });
  const operations: PluginOperations = {
    kind: 'markdown',
    commitContent: commits.content,
    commitMap: commits.map,
    commitStore: storeStoryText,
    claim,
    // The story's one edit is always the selected one, so there is none to select.
    selectEdit: () => false,
  };
  return { content, mapContent, operations };
}
