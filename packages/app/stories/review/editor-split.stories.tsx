import { useEffect, useRef, useState } from 'react';
import type { Story } from '@ladle/react';
import {
  Button,
  CloseIcon,
  DockLeftIcon,
  DockRightIcon,
  DrawerSourceEditor,
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type PanelImperativeHandle,
} from '@project/ui';
import { Application } from '#components/Application';
import { storyOpening, storySpaces } from '../support/application';
import { authoredSnapshot } from '../support/spaces';
import './editor-split.css';

export default { title: 'Review/Editor Split' };

const documents = [
  {
    name: 'Markdown',
    source:
      '# Rendering notes\n\n- Arrange Resources on the Map.\n- Follow Edges through the active Graph.\n',
  },
  {
    name: 'Mermaid',
    source: 'flowchart LR\n    Map --> Graph\n    Graph --> Resources\n',
  },
] as const;

type DocumentName = (typeof documents)[number]['name'];

async function openReviewSpace() {
  const snapshot = {
    ...authoredSnapshot,
    document: { ...authoredSnapshot.document, title: 'Rendering review' },
  };
  const spaces = storySpaces(snapshot.id, [snapshot]);
  return storyOpening(spaces, await spaces.open(snapshot.id));
}

function EditorSplit({ narrowPreview = false }: { readonly narrowPreview?: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const editor = useRef<PanelImperativeHandle>(null);
  const reopen = useRef<HTMLButtonElement>(null);
  const [narrow, setNarrow] = useState(narrowPreview);
  const [side, setSide] = useState<'left' | 'right'>('right');
  const [editorWidth, setEditorWidth] = useState(40);
  const [active, setActive] = useState<DocumentName>('Markdown');
  const [open, setOpen] = useState<readonly DocumentName[]>(['Markdown', 'Mermaid']);
  const [drafts, setDrafts] = useState<Record<DocumentName, string>>({
    Markdown: documents[0].source,
    Mermaid: documents[1].source,
  });

  useEffect(() => {
    const element = frame.current;
    if (element === null) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setNarrow(entry.contentRect.width < 640);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const show = (name: DocumentName) => {
    setOpen((previous) => (previous.includes(name) ? previous : [...previous, name]));
    setActive(name);
  };

  const close = () => {
    const remaining = open.filter((name) => name !== active);
    const next = remaining[0];
    setOpen(remaining);
    if (next === undefined) reopen.current?.focus();
    else setActive(next);
  };

  const editorSize = narrow ? 48 : editorWidth;
  const mapPane = (
    <ResizablePanel key="map" id="map" defaultSize={`${100 - editorSize}%`} minSize="25%">
      <section
        aria-label="Map viewport"
        className="editor-split-map relative isolate size-full [&_.shell]:h-full! [&>div]:h-full"
      >
        <Application resolve={openReviewSpace} />
      </section>
    </ResizablePanel>
  );

  const divider = <ResizableHandle key="divider" withHandle aria-label="Resize Map and editor" />;
  const pane = (
    <ResizablePanel
      key="editor"
      id="editor"
      panelRef={editor}
      defaultSize={`${editorSize}%`}
      minSize="25%"
    >
      <section aria-label="Source editor" className="flex size-full min-w-0 flex-col bg-card">
        <Tabs
          className="min-h-0 flex-1 gap-0"
          value={active}
          onValueChange={(value) => {
            const tab = open.find((name) => name === value);
            if (tab !== undefined) setActive(tab);
          }}
        >
          <div className="flex shrink-0 items-center gap-1 border-b px-2 py-1">
            <TabsList variant="line" aria-label="Source tabs" className="mr-auto min-w-0">
              {open.map((name) => (
                <TabsTrigger key={name} value={name}>
                  {name}
                </TabsTrigger>
              ))}
            </TabsList>
            {!narrow && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={side === 'right' ? 'Move editor left' : 'Move editor right'}
                onClick={() => setSide(side === 'right' ? 'left' : 'right')}
              >
                {side === 'right' ? <DockLeftIcon /> : <DockRightIcon />}
              </Button>
            )}
            <Button variant="ghost" size="icon" aria-label={`Close ${active}`} onClick={close}>
              <CloseIcon />
            </Button>
          </div>
          {open.map((name) => (
            <TabsContent
              key={name}
              value={name}
              keepMounted
              className="relative min-h-0 overflow-hidden"
            >
              <DrawerSourceEditor
                ariaLabel={`${name} source`}
                className="size-full overflow-auto"
                value={drafts[name]}
                onValueChange={(value) => setDrafts((previous) => ({ ...previous, [name]: value }))}
              />
            </TabsContent>
          ))}
        </Tabs>
      </section>
    </ResizablePanel>
  );

  return (
    <div
      ref={frame}
      className={`mx-auto flex h-svh flex-col overflow-hidden bg-background ${narrowPreview ? 'max-w-[390px]' : ''}`}
    >
      <div
        role="group"
        aria-label="Review editor launchers"
        className="flex shrink-0 flex-wrap gap-1 border-b px-2 py-1"
      >
        <Button ref={reopen} size="compact" variant="ghost" onClick={() => show('Markdown')}>
          Edit Markdown
        </Button>
        <Button size="compact" variant="ghost" onClick={() => show('Mermaid')}>
          Edit Mermaid
        </Button>
      </div>
      <ResizablePanelGroup
        className="min-h-0 flex-1"
        orientation={narrow ? 'vertical' : 'horizontal'}
        onResized={(byPerson) => {
          if (byPerson && !narrow && editor.current !== null)
            setEditorWidth(editor.current.getSize().asPercentage);
        }}
      >
        {open.length === 0
          ? [mapPane]
          : narrow || side === 'right'
            ? [mapPane, divider, pane]
            : [pane, divider, mapPane]}
      </ResizablePanelGroup>
    </div>
  );
}

export const Desktop: Story = () => <EditorSplit />;
Desktop.meta = { iframed: true };

export const Narrow: Story = () => <EditorSplit narrowPreview />;
Narrow.meta = { iframed: true };
