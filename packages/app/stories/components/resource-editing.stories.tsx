import { useRef, useState, useSyncExternalStore } from 'react';
import type { Story } from '@ladle/react';
import { titleName, uuidSchema, type JsonValue } from '@project/core';
import {
  createSourceEditorDrawerStore,
  PluginResource,
  SourceEditorDrawerProvider,
  type PluginCommits,
  type PluginHostClaim,
  type PluginOperations,
} from '@project/ui';
import { SourceEditDrawer } from '#components/SourceEditDrawer';
import { resourceSizeVars } from '#src/resource';
import { pluginSurfaceOperations, type PluginHost } from '#src/plugin-host/plugin-commits';
import { createPluginGate } from '#src/plugin-host/plugin-gate';
import type { ResourceFrameStyle } from '../support/CanvasResourceSpecimen';
import { storeStoryText, storyText } from '../support/story-assets';

export default { title: 'Components/Resource/Editing' };

/**
 * The Resource's own title editor, entirely private to the host: begins from
 * the Title's native control, keeps a refused draft local with a field-local
 * error, completes and exits on Enter, cancels on Escape, and returns focus to
 * the Resource around it. A Closed Markdown Resource, drawn by its plugin
 * through the Map surface's host (ADR 0142).
 */
function TitleEditingResource({ initialTitle }: { readonly initialTitle: string }) {
  const [title, setTitle] = useState(initialTitle);
  const [editing, setEditing] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const [content] = useState<JsonValue>(() => ({ url: storyText('## Open Resource body') }));

  return (
    <div style={resourceSizeVars}>
      <div
        role="group"
        // The Resource's **name**, which is the Title's first line: everything that
        // refers to a Resource rather than drawing it shows that and nothing
        // else (ADR 0083). The ladder belongs to the drawn Resource alone.
        aria-label={`${titleName(title)} on the canvas`}
        tabIndex={-1}
        ref={group}
        data-testid="resource-group"
      >
        <PluginResource
          resourceId="story-closed-title"
          kind="markdown"
          title={{
            title,
            readOnly: false,
            onReturnFocus: () => group.current?.focus(),
            onBeginTitleEdit: editing ? undefined : () => setEditing(true),
            editor: editing
              ? {
                  onComplete: (draft: string) => {
                    if (draft.trim().length === 0) return 'A Resource title is required.';
                    setTitle(draft);
                    setEditing(false);
                    return null;
                  },
                  onCancel: () => setEditing(false),
                }
              : undefined,
          }}
          content={content}
          mapContent={{ open: false }}
          outline="rectangle"
          state={editing ? 'editing' : 'rest'}
          graphColor="#ffc53d"
          readOnly={false}
          operations={{ kind: 'markdown' }}
        />
      </div>
    </div>
  );
}

/**
 * The same Title editor on an Open Resource, which its plugin draws (ADR
 * 0142): an Open Markdown Resource's Title is the host's, so its editor is the
 * one a Closed Resource draws, and the text stays drawn while it runs.
 */
function OpenTitleEditingResource({ initialTitle }: { readonly initialTitle: string }) {
  const [title, setTitle] = useState(initialTitle);
  const [editing, setEditing] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const [content] = useState<JsonValue>(() => ({ url: storyText('## Open Resource body') }));
  return (
    <div style={openFrame}>
      <div
        role="group"
        aria-label={`${titleName(title)} on the canvas`}
        tabIndex={-1}
        ref={group}
        data-testid="resource-group"
      >
        <PluginResource
          resourceId="story-open-title"
          kind="markdown"
          title={{
            title,
            readOnly: false,
            onReturnFocus: () => group.current?.focus(),
            onBeginTitleEdit: editing ? undefined : () => setEditing(true),
            editor: editing
              ? {
                  onComplete: (draft: string) => {
                    if (draft.trim().length === 0) return 'A Resource title is required.';
                    setTitle(draft);
                    setEditing(false);
                    return null;
                  },
                  onCancel: () => setEditing(false),
                }
              : undefined,
          }}
          content={content}
          mapContent={{ open: true }}
          outline="rectangle"
          state={editing ? 'editing' : 'rest'}
          graphColor="#ffc53d"
          readOnly={false}
          operations={{ kind: 'markdown' }}
        />
      </div>
    </div>
  );
}

/**
 * A third specimen, and the one the heading nesting is proved on.
 *
 * The two above it are titled on one line, which is the shape the in-place
 * geometry of this editor is a promise about.
 * That shape cannot tell ADR 0083's two arrangements apart: `Edit Title <name>`
 * and the heading's own name are then the same string, so a control that had
 * swallowed the heading, and an implementation that drew the name and dropped
 * every line after it, both read as correct. A ladder is what separates them.
 *
 * Named differently from the others on purpose — the Resource's name is its first
 * line, so `Auth` is what every control on this specimen is named after, and a
 * lookup cannot cross specimens by accident.
 */
const ladderTitle = 'Auth\nhow tokens are minted\ndraft, 2026';

/** The Title opens its editor with the value selected, keeps a refused draft field-local, and completes on Enter or cancels on Escape — for a Closed, an Open and a laddered Resource. */
export const Title: Story = () => (
  <div className="flex flex-wrap items-start gap-8 p-8">
    <section aria-label="Closed Resource title editing" className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">Closed</p>
      <TitleEditingResource initialTitle="Draft entry" />
    </section>
    <section aria-label="Open Resource title editing" className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">Open</p>
      <OpenTitleEditingResource initialTitle="Draft entry" />
    </section>
    <section aria-label="Laddered Resource title editing" className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">Title Lines</p>
      <TitleEditingResource initialTitle={ladderTitle} />
    </section>
  </div>
);

const openFrame: ResourceFrameStyle = {
  '--resource-width': '480px',
  '--resource-height': '360px',
  width: '480px',
  height: '360px',
};

const markdown = `## Placement is authored

A **Map** owns explicit Resource rects. A strategy only computes placement.`;

/**
 * The story's own host for one Markdown Resource: its content and Map content
 * in state, every commit answered `completed`, and a Claim that hands the
 * plugin those same commits while it is held.
 */
function useStoryHost(initialText: string) {
  const [content, setContent] = useState<JsonValue>({ url: storyText(initialText) });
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
    // The host offers a store only where it says so: Save stores its text in
    // the catalogue's asset store.
    commitStore: storeStoryText,
    claim,
  };
  return { content, mapContent, operations };
}

/** The drawer has no Command Dock beside it here, so nothing insets it. */
const NO_INSET = {};

/**
 * An Open Markdown Resource drawn by its plugin through the Map surface's host
 * (ADR 0142), with the application's Editor Drawer rendered after the area it
 * lies over, as the Space draws it (ADR 0193). It begins an edit from its
 * rendered body or rail, draws the source in the drawer, keeps blur and Escape
 * inert, and ends through Save, Mod-Enter or its tab's close, storing its text
 * in the catalogue's asset store.
 */
export const Markdown: Story = () => {
  const { content, mapContent, operations } = useStoryHost(markdown);
  const group = useRef<HTMLDivElement>(null);
  const [edits] = useState(createSourceEditorDrawerStore);
  const [area, setArea] = useState<HTMLDivElement | null>(null);
  return (
    <SourceEditorDrawerProvider store={edits}>
      <div ref={setArea} className="relative flex h-dvh flex-col items-start gap-3 p-8">
        <div
          role="group"
          aria-label="Strategies on the canvas"
          tabIndex={-1}
          ref={group}
          style={openFrame}
        >
          <PluginResource
            resourceId="story-markdown"
            kind="markdown"
            title={{
              title: 'Strategies',
              readOnly: true,
              onReturnFocus: () => group.current?.focus(),
            }}
            content={content}
            mapContent={mapContent}
            outline="rectangle"
            state="selected"
            graphColor="#ffc53d"
            readOnly={false}
            operations={operations}
          />
        </div>
      </div>
      <SourceEditDrawer store={edits} container={area} inset={NO_INSET} />
    </SourceEditorDrawerProvider>
  );
};

const SEVERAL = [
  {
    id: uuidSchema.parse('00000000-0000-4000-8000-00000000e001'),
    title: 'Field notes',
    color: '#1f77b4',
  },
  {
    id: uuidSchema.parse('00000000-0000-4000-8000-00000000e002'),
    title: 'Reading list',
    color: '#2ca02c',
  },
  {
    id: uuidSchema.parse('00000000-0000-4000-8000-00000000e003'),
    title: 'Request flow',
    color: '#9467bd',
  },
] as const;

const closedFrame: ResourceFrameStyle = {
  '--resource-width': '240px',
  '--resource-height': '120px',
  width: '240px',
  height: '120px',
};

/** Every surface on this story may author its Resource. */
const AUTHORING = { authorOnCanvas: true, editable: true };

/**
 * Three Closed Markdown Resources over the application's one Claim chain
 * (`plugin-gate.ts`), each offered what the canvas offers it, with the Editor
 * Drawer after them: Edit on one while another's edit is open opens a second
 * tab, and selecting a tab moves the Claim (ADR 0193). Each Save lands in the
 * story's own state.
 */
export const SeveralEdits: Story = () => {
  const [gate] = useState(createPluginGate);
  const chain = useSyncExternalStore(gate.subscribe, gate.getState, gate.getState);
  useSyncExternalStore(gate.subscribe, gate.parked, gate.parked);
  const [texts, setTexts] = useState<Readonly<Record<string, JsonValue>>>(() =>
    Object.fromEntries(
      SEVERAL.map(({ id, title }) => [id, { url: storyText(`# ${title}\n\nNotes on ${title}.`) }]),
    ),
  );
  const host: PluginHost = {
    gate,
    claims: chain,
    replacementEpoch: () => 0,
    complete: (completion) => {
      if (completion.kind !== 'changed-content') return { kind: 'unchanged' };
      setTexts((before) => ({ ...before, [completion.resourceId]: completion.content }));
      return { kind: 'completed' };
    },
    report: (error) => {
      console.error(error);
    },
    assets: { store: storeStoryText },
    document: () => undefined,
  };
  const [edits] = useState(createSourceEditorDrawerStore);
  const [area, setArea] = useState<HTMLDivElement | null>(null);
  const groups = useRef(new Map<string, HTMLDivElement>());
  return (
    <SourceEditorDrawerProvider store={edits}>
      <div ref={setArea} className="relative flex h-dvh flex-col items-start gap-3 p-8">
        {SEVERAL.map(({ id, title, color }) => (
          <div
            key={id}
            role="group"
            aria-label={`${title} on the canvas`}
            tabIndex={-1}
            ref={(element) => {
              if (element !== null) groups.current.set(id, element);
            }}
            style={closedFrame}
          >
            <PluginResource
              resourceId={id}
              kind="markdown"
              title={{
                title,
                readOnly: true,
                onReturnFocus: () => groups.current.get(id)?.focus(),
              }}
              content={texts[id]}
              mapContent={{ open: false }}
              outline="rectangle"
              state="selected"
              graphColor={color}
              borderColor={color}
              readOnly={false}
              operations={pluginSurfaceOperations('markdown', id, AUTHORING, host)}
            />
          </div>
        ))}
      </div>
      <SourceEditDrawer store={edits} container={area} inset={NO_INSET} />
    </SourceEditorDrawerProvider>
  );
};
