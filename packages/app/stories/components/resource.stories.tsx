import { useState } from 'react';
import type { Story } from '@ladle/react';
import {
  RESOURCE_SHAPES,
  resolvedMapContent,
  uuidSchema,
  type JsonValue,
  type Map,
  type Resource,
  type ResourceBorder,
  type ResourceShape,
} from '@project/core';
import { referenceMapContentSchema } from '@project/plugin-reference/domain';
import type { Answer } from '@project/resource-api/domain';
import { urMapContentSchema } from '@project/plugin-ur/domain';
import { productDestinationPath, type ProductDestination } from '@project/http';
import { PluginAssetsProvider, PluginResource, type CanvasResourceState } from '@project/ui';
import { spaceEntityActions } from '#src/entity-actions';
import { resourceSizeVars } from '#src/resource';
import { CanvasResourceSpecimen } from '../support/CanvasResourceSpecimen';
import { CatalogueSection, Specimen } from '../support/Catalogue';
import { requireDefaultMap } from '#src/map-resolution';
import { CanvasResourceNodeSpecimen, type DrawnMap } from '../support/ReactFlowCanvas';
import { resourceIds, GRAPH_PALETTE } from '../support/fixture';
import { authoredSpace, imageReferenceIds, imageReferenceSpace } from '../support/spaces';
import harbour from '#fixture-assets/fZoCiTSlSs9w9S87nrFeaOkPdKB4wvFrbWfaMn23ZOs.png';
import '../support/inventory.css';
import { storyText } from '../support/story-assets';

export default { title: 'Components/Resource' };

export const Border: Story = () => {
  const [border, setBorder] = useState<ResourceBorder>();
  return (
    <div className="inv inv-sheet" style={resourceSizeVars}>
      <CatalogueSection title="Resource border">
        <PluginResource
          resourceId={resourceIds.strategies}
          kind="ur"
          title={{ title: 'Decision', readOnly: true, onReturnFocus: () => undefined }}
          content={{}}
          mapContent={{}}
          outline="rectangle"
          state="selected"
          graphColor="#ffc53d"
          border={border}
          onBorderChange={setBorder}
          readOnly={false}
          operations={{ kind: 'ur' }}
        />
      </CatalogueSection>
    </div>
  );
};

export const States: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resource states"
      note="The shared PluginResource presentation contract, drawn statically for rest, selected and dragging. Hover and selection are proven live in Hover and selection, and title editing in Title editing."
    >
      <div className="inv-row">
        <Specimen label="resource · rest">
          <CanvasResourceSpecimen title="Strategies" />
        </Specimen>
        <Specimen label="resource · selected">
          <CanvasResourceSpecimen title="Strategies" state="selected" />
        </Specimen>
        <Specimen label="resource · dragging">
          <CanvasResourceSpecimen title="Strategies" state="dragging" />
        </Specimen>
        <Specimen label="reference · rest">
          <CanvasResourceSpecimen title="Opening, again" kind="reference" />
        </Specimen>
        <Specimen label="reference · selected">
          <CanvasResourceSpecimen title="Opening, again" kind="reference" state="selected" />
        </Specimen>
        <Specimen label="reference · dragging">
          <CanvasResourceSpecimen title="Opening, again" kind="reference" state="dragging" />
        </Specimen>
      </div>
    </CatalogueSection>
  </div>
);

/**
 * The one Title with no break in it: the ordinary case, and the Title InfinityCube has
 * always drawn.
 */
const ONE_LINE_TITLE = 'Strategies';

/**
 * Three Title Lines the author typed — `title`, `subtitle`, `caption` (ADR
 * 0083). Each is short enough to draw on one visual line, so what the ladder
 * does to type is legible without any line also wrapping.
 */
const THREE_LINE_TITLE = 'Strategies\nno strategy is privileged\ngrid is one member of a set';

/**
 * More Title Lines than any Resource draws, each long enough to wrap: the Title
 * wider than any Shape's inscribed rectangle.
 */
const OVERLONG_TITLE =
  'Why authored placement beats a layout engine\nno strategy is privileged over any other\ngrid is one member of a growing set\nand a fourth line\nand a fifth';

/**
 * One Title Line, long enough that the box breaks it. A break the box chose is
 * not a rung: every visual line of this is still the `title` role.
 */
const WRAPPING_TITLE = 'Why authored placement beats a layout engine that reshuffles on every edit';

/**
 * Every kind `PluginResource` declares, with the label each specimen carries,
 * but the Image Resource, which is its picture and has no Closed state (ADR
 * 0142); `Image Resource` draws it.
 *
 * The creation ghost is in the list and is not a Resource: it is what the canvas
 * draws while a new Resource is being placed, a Markdown Resource with no
 * operations, content or authored open state. Leaving it out would make this
 * story "every kind but one", which is the shape this story exists to stop.
 */
const CLOSED_KINDS = [
  { kind: 'markdown', label: 'markdown' },
  // A Reference Resource is made from its Target, which its content names.
  { kind: 'reference', label: 'reference', content: { target: resourceIds.strategies } },
  // A Space Resource is created with the Space it shows, which its content names.
  {
    kind: 'space',
    label: 'space',
    content: {
      spaceId: '00000000-0000-4000-8000-000000000020',
      map: '00000000-0000-4000-8000-000000000021',
      graph: '00000000-0000-4000-8000-000000000022',
    },
  },
  { kind: 'ur', label: 'ur' },
  { kind: 'markdown', label: 'creation ghost' },
] as const satisfies readonly {
  kind: string;
  label: string;
  content?: unknown;
}[];

/**
 * The whole of a Closed Resource, at rest, for every kind the component draws.
 *
 * No other story shows a Closed Resource entire: `States`, `Kinds`, `Hover`, `Colours`,
 * `Open and close`, `Open Reference Resource` and `Resize control` are each a
 * slice, and an element drawn only in a slice nobody reviews goes unreviewed.
 *
 * What every specimen below draws, and all it draws: the Resource's border —
 * dotted for a Reference Resource, solid for every other kind — and the
 * Resource's Title, as one `.canvas-resource__title-line` per Title Line. Nothing
 * is drawn beneath the Title: a closed Resource's whole content is the Title its
 * author wrote. A Closed Resource draws its kind glyph at its top-right corner,
 * whether or not it has a toolbar; an Open Resource draws none, and nor does an
 * Ur Resource, whose Shape says what it is. No specimen is
 * handed an authoring callback, so no toolbar is drawn (ADR 0102); `Hover` and
 * `Actions` are where the commands live.
 */
export const Closed: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Closed Resource"
      note="Every kind PluginResource draws, at rest and at the one authored Closed Size, each with a one-line Title beside a three-line one. A Closed Resource draws its border — dotted only for a Reference Resource — and its Title Lines, and beneath the Title it draws nothing. A Closed Resource draws its kind glyph at its top-right corner, with or without a toolbar; an Open Resource draws none, and nor does an Ur Resource, whose Shape says what it is."
    >
      <div className="inv-row">
        {CLOSED_KINDS.map((entry) => (
          <Specimen key={entry.label} label={`${entry.label} · one line`}>
            <CanvasResourceSpecimen
              kind={entry.kind}
              title={ONE_LINE_TITLE}
              content={'content' in entry ? entry.content : undefined}
            />
          </Specimen>
        ))}
      </div>
      <div className="inv-row">
        {CLOSED_KINDS.map((entry) => (
          <Specimen key={entry.label} label={`${entry.label} · three lines`}>
            <CanvasResourceSpecimen
              kind={entry.kind}
              title={THREE_LINE_TITLE}
              content={'content' in entry ? entry.content : undefined}
            />
          </Specimen>
        ))}
      </div>
    </CatalogueSection>
    <CatalogueSection
      title="An authored break is not a wrapped break"
      note="Left: one Title Line the box breaks over several visual lines — all of it the title role, at one size and one weight. Right: three Title Lines the author typed — title, then subtitle, then caption, descending in size and weight. Same component, same width; only the ladder tells them apart."
    >
      <div className="inv-row">
        <Specimen label="one Title Line, wrapped">
          <CanvasResourceSpecimen title={WRAPPING_TITLE} />
        </Specimen>
        <Specimen label="three Title Lines, authored">
          <CanvasResourceSpecimen title={THREE_LINE_TITLE} />
        </Specimen>
      </div>
    </CatalogueSection>
  </div>
);
Closed.storyName = 'Closed';

/** The size the resized specimens are drawn at, as an author resizes an Ur Resource to. */
const RESIZED_SPECIMEN_SIZE = { width: 440, height: 260 } as const;

/**
 * Every Shape a Map may give an Ur Resource (ADR 0121), drawn at the Closed
 * Size and at a larger size it is resized to: the rectangle is the Resource's own
 * border, and every other Shape is an outline touching the midpoint of each
 * side of the Resource's rect, with the Title ladder centred in the rectangle
 * inscribed in it. The rectangle draws the ladder centred in its rect. No
 * Shape draws a kind glyph: the Shape says what the Resource is.
 */
export const ResourceShapes: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resource Shapes"
      note="Each Shape a Map may give an Ur Resource, the one kind that takes a Shape, drawn at the Closed Size with a one-line Title above a three-line one and an overlong one, and resized larger below them. A Shape is drawn alike at any size. Every outline touches the midpoint of each side of the Resource's rect, where Edges attach, and the Title sits inside it with no kind glyph, the Shape saying what the Resource is. Every Shape draws the Title ladder, clamped to the lines its inscribed rectangle holds at the Closed Size; resizing wider gives each line more room."
    >
      <div className="inv-row">
        {RESOURCE_SHAPES.map((resourceShape) => (
          <Specimen key={resourceShape} label={`${resourceShape} · one line`}>
            <CanvasResourceSpecimen kind="ur" shape={resourceShape} title={ONE_LINE_TITLE} />
          </Specimen>
        ))}
      </div>
      <div className="inv-row">
        {RESOURCE_SHAPES.map((resourceShape) => (
          <Specimen key={resourceShape} label={`${resourceShape} · three lines`}>
            <CanvasResourceSpecimen kind="ur" shape={resourceShape} title={THREE_LINE_TITLE} />
          </Specimen>
        ))}
      </div>
      <div className="inv-row">
        {RESOURCE_SHAPES.map((resourceShape) => (
          <Specimen key={resourceShape} label={`${resourceShape} · overlong`}>
            <CanvasResourceSpecimen kind="ur" shape={resourceShape} title={OVERLONG_TITLE} />
          </Specimen>
        ))}
      </div>
      <div className="inv-row">
        {RESOURCE_SHAPES.map((resourceShape) => (
          <Specimen key={resourceShape} label={`${resourceShape} · resized`}>
            <CanvasResourceSpecimen
              kind="ur"
              shape={resourceShape}
              title={THREE_LINE_TITLE}
              size={RESIZED_SPECIMEN_SIZE}
            />
          </Specimen>
        ))}
      </div>
    </CatalogueSection>
  </div>
);

/** Every Shape but the rectangle, whose treatments are the Resource's own border and shadow. */
const DRAWN_RESOURCE_SHAPES = RESOURCE_SHAPES.filter(
  (resourceShape) => resourceShape !== 'rectangle',
);

/**
 * The selection ring on a Shape (ADR 0121), at the Closed Size and resized: it
 * follows the outline rather than the bounding rect.
 */
export const ResourceShapeTreatments: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resource Shape treatments"
      note="A selected Ur Resource's ring is a stroke of its Shape's own outline, at any size, so it is not drawn as the rect the Shape sits in."
    >
      <div className="inv-row">
        {DRAWN_RESOURCE_SHAPES.map((resourceShape) => (
          <Specimen key={resourceShape} label={`${resourceShape} · selected`}>
            <CanvasResourceSpecimen
              kind="ur"
              shape={resourceShape}
              title={ONE_LINE_TITLE}
              state="selected"
            />
          </Specimen>
        ))}
      </div>
      <div className="inv-row">
        {DRAWN_RESOURCE_SHAPES.map((resourceShape) => (
          <Specimen key={resourceShape} label={`${resourceShape} · resized, selected`}>
            <CanvasResourceSpecimen
              kind="ur"
              shape={resourceShape}
              title={ONE_LINE_TITLE}
              state="selected"
              size={RESIZED_SPECIMEN_SIZE}
            />
          </Specimen>
        ))}
      </div>
    </CatalogueSection>
  </div>
);

/**
 * An Ur Resource's Shape chosen from its rail (ADR 0121): the control's face is
 * the Shape it is drawn in, and its list draws each Shape beside its name.
 */
export const ResourceShapeChoice: Story = () => {
  const [resourceShape, setResourceShape] = useState<ResourceShape>('rectangle');
  return (
    <div className="p-8" style={resourceSizeVars}>
      <PluginResource
        resourceId="decide"
        kind="ur"
        title={{ title: 'Decide', readOnly: false, onReturnFocus: () => undefined }}
        content={{}}
        mapContent={{ shape: resourceShape }}
        outline={resourceShape}
        state="selected"
        graphColor="#ffc53d"
        readOnly={false}
        operations={{
          kind: 'ur',
          commitMap: (next) => {
            const parsed = urMapContentSchema.safeParse(next);
            if (!parsed.success) return Promise.resolve({ refused: 'Not a Shape.' });
            setResourceShape(parsed.data.shape);
            return Promise.resolve('completed');
          },
        }}
      />
    </div>
  );
};
ResourceShapeChoice.meta = { iframed: true };

export const Kinds: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resource kinds"
      note="Kind changes the icon and the border treatment (a Reference Resource's dotted border) without adding a textual kind label. This story exercises PluginResource's presentation interface directly."
    >
      <div className="inv-row">
        <Specimen label="markdown">
          <CanvasResourceSpecimen title="Strategies" kind="markdown" />
        </Specimen>
        <Specimen label="markdown · long title">
          <CanvasResourceSpecimen title="Why authored placement beats a layout engine that reshuffles on every edit" />
        </Specimen>
        <Specimen label="reference">
          <CanvasResourceSpecimen title="Opening, again" kind="reference" />
        </Specimen>
      </div>
    </CatalogueSection>
  </div>
);

/**
 * **The rail does not carry the Graph's colour, and this is where that is
 * shown.**
 *
 * Each specimen is the real `ResourceNode` at one palette colour, drawn selected so
 * both halves of the answer are on screen at rest: the Resource's commands sit on
 * the shared neutral command surface — the same one the Command Dock wears, and
 * the same at every colour — while the authoring handles around the Resource are
 * painted the Active Graph's own. The colour still says *which Graph*; it says
 * it where a Graph is, on the connections and the points they leave from,
 * rather than as a wash behind a toolbar.
 */
export const Colours: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resource colours"
      note="A Resource's revealed commands are the shared neutral command surface at every Active Graph colour. The colour identifies the Graph on the Resource's authoring handles and on its Edges instead. These are the complete catalogue palette examples."
    >
      <div className="inv-row">
        {GRAPH_PALETTE.map((color) => (
          <Specimen key={color} label={color}>
            <CanvasResourceNodeSpecimen selected graphColor={color} />
          </Specimen>
        ))}
      </div>
    </CatalogueSection>
  </div>
);
Colours.storyName = 'Colours';
Colours.meta = { iframed: true };

export const Hover: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Hover and selection"
      note="Move the pointer over the real React Flow node to reveal its Edge handles; hovering reveals none of its commands. Select it to draw its commands in React Flow's NodeToolbar, above its top-right corner."
    >
      <div className="inv-row">
        <Specimen label="hover to show Edge handles, select to show commands">
          <CanvasResourceNodeSpecimen />
        </Specimen>
        <Specimen label="selected · hover for combined state">
          <CanvasResourceNodeSpecimen selected />
        </Specimen>
        <Specimen label="read-only · no authoring affordances">
          <CanvasResourceNodeSpecimen readOnly selected />
        </Specimen>
      </div>
    </CatalogueSection>
  </div>
);
Hover.meta = { iframed: true };

/**
 * The same reveal, seen from the other side: a Resource being moved draws no
 * chrome, although a drag satisfies every condition the chrome is revealed by —
 * the pointer stays on the Resource it is carrying, and React Flow Selects it as
 * the gesture begins. So this is a live drag of the real production `ResourceNode`
 * rather than the static dragging treatment `States` draws, and what it shows is
 * the withdrawal and its return on release.
 */
export const Drag: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Drag"
      note="Press the Resource and move it: its toolbar and its Edge handles both return to rest for the gesture. On release the drag has Selected it, so its toolbar is drawn again, and hovering it reveals its handles."
    >
      <div className="inv-row">
        <Specimen label="drag to return the chrome to rest">
          <CanvasResourceNodeSpecimen draggable />
        </Specimen>
      </div>
    </CatalogueSection>
  </div>
);
Drag.meta = { iframed: true };

/** A specimen that keeps its own size in state, so a real drag on the real
 *  production control actually grows the real node — the round trip
 *  `SpaceCanvas` makes through Space Authoring, condensed to local state. */
function ResizableSpecimen({
  open = false,
  selected = true,
  resourceShape,
}: {
  readonly open?: boolean;
  readonly selected?: boolean;
  readonly resourceShape?: ResourceShape;
}) {
  const [size, setSize] = useState({ width: 480, height: 360 });
  return (
    <CanvasResourceNodeSpecimen
      open={open}
      selected={selected}
      nodeSize={size}
      onResize={setSize}
      stageClassName="inv-resource-node-stage--large"
      resourceShape={resourceShape}
    />
  );
}

/**
 * A selected Resource, Open or Closed, exposes one bottom-right resize control,
 * and an unselected one exposes none (ADR 0122). A selected Shape other than the
 * rectangle draws a thin frame at its rect, so the control sits on its corner.
 * Every specimen mounts the real production `ResourceNode` through the real
 * `nodeTypes`, so what is proved here is the shared Resource control rather than
 * a facsimile of it.
 */
export const ResizeControl: Story = () => (
  <div className="inv inv-sheet" style={resourceSizeVars}>
    <CatalogueSection
      title="Resize control"
      note="A selected Resource, Open or Closed, offers its bottom-right control; drag it. An unselected Resource offers none, and a selected Shape frames its rect so the control sits on its corner."
    >
      <div className="inv-row">
        <Specimen label="Open · Selected">
          <section aria-label="Open Resource">
            <ResizableSpecimen open />
          </section>
        </Specimen>
        <Specimen label="Closed · Selected">
          <section aria-label="Closed Resource">
            <ResizableSpecimen />
          </section>
        </Specimen>
        <Specimen label="Unselected · no control">
          <section aria-label="Unselected Resource">
            <ResizableSpecimen open selected={false} />
          </section>
        </Specimen>
        <Specimen label="diamond · Selected">
          <section aria-label="Selected Shape">
            <ResizableSpecimen resourceShape="diamond" />
          </section>
        </Specimen>
      </div>
    </CatalogueSection>
  </div>
);
ResizeControl.storyName = 'Resize control';
ResizeControl.meta = { iframed: true };

/**
 * One instance wired the way `ResourceNode` wires the production host: real
 * selection and dragging toggles standing in for React Flow's own, its
 * plugin's Open and Close committing its Map content, and a visible record of
 * when it fired — so the story proves the same exposure the production graph
 * does, not a facsimile of it.
 */
function Instance({
  initialTitle,
  kind = 'markdown',
}: {
  readonly initialTitle: string;
  readonly kind?: 'markdown' | 'reference';
}) {
  const [title] = useState(initialTitle);
  const [selected, setSelected] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [open, setOpen] = useState(false);
  // Open and Close are the plugin's Map content, which it commits (ADR 0142).
  const commitMap = (next: JsonValue): Promise<Answer> => {
    setOpen(referenceMapContentSchema.safeParse(next).data?.open === true);
    return Promise.resolve('completed');
  };
  const [content] = useState<JsonValue>(() =>
    kind === 'reference'
      ? { target: resourceIds.strategies }
      : { url: storyText('Markdown content') },
  );
  const state: Exclude<CanvasResourceState, 'editing'> = dragging
    ? 'dragging'
    : selected
      ? 'selected'
      : 'rest';
  return (
    <div className="flex flex-col items-start gap-2">
      <div
        role="group"
        aria-label={`${title} on the canvas`}
        tabIndex={-1}
        onClick={() => setSelected(true)}
      >
        <PluginResource
          resourceId={`instance-${kind}`}
          kind={kind}
          title={{ title, readOnly: true, onReturnFocus: () => undefined }}
          content={content}
          mapContent={{ open }}
          outline="rectangle"
          state={state}
          graphColor="#ffc53d"
          readOnly={false}
          operations={{ kind, commitMap }}
        />
      </div>
      <label className="flex items-center gap-1 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={dragging}
          onChange={(event) => setDragging(event.target.checked)}
        />
        Dragging
      </label>
      {kind === 'markdown' && (
        <p className="text-xs text-muted-foreground" data-testid="open-report">
          {open ? `${title} is open.` : `${title} is closed.`}
        </p>
      )}
    </div>
  );
}

/**
 * The production component's keyboard, pointer and callback behaviour: real
 * hover, click-to-select, a dragging toggle standing in for React Flow's own,
 * and keyboard-focusable Resource actions. `States` above is the visual reference;
 * this is its behaviour proof.
 */
export const Actions: Story = () => (
  <div className="flex flex-wrap gap-8 p-8" style={resourceSizeVars}>
    <Instance initialTitle="Strategies" />
    <Instance initialTitle="Opening, again" kind="reference" />
  </div>
);

const closedFrame = { width: 240, height: 135 };
const openFrame = { width: 480, height: 360 };

const openMarkdown = `## Placement is authored

A **Map** owns explicit Resource rects. A strategy only computes placement.

- Open in place
- Edit the source
- Keep the canvas beneath it`;

/** The Resource's actual Open and Close operation, including its change in authored size. */
export const OpenAndClose: Story = () => {
  const [open, setOpen] = useState(false);
  const [longOpen, setLongOpen] = useState(true);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    return 'completed' as const;
  };
  const changeLongOpen = (next: boolean) => {
    setLongOpen(next);
    return 'completed' as const;
  };

  return (
    <div className="flex flex-wrap items-start gap-8 p-8">
      <section aria-label="Interactive Resource" className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground">{open ? 'Open' : 'Closed'}</p>
        <CanvasResourceNodeSpecimen
          open={open}
          onOpenChange={changeOpen}
          content={{ kind: 'markdown', content: { url: storyText(openMarkdown) }, via: 'self' }}
          nodeSize={open ? openFrame : closedFrame}
          stageClassName="inv-resource-node-stage--large"
        />
      </section>
      <section aria-label="Long Markdown Resource" className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground">
          {longOpen ? 'Open' : 'Closed'} · long Markdown
        </p>
        <CanvasResourceNodeSpecimen
          open={longOpen}
          onOpenChange={changeLongOpen}
          title="Long Markdown"
          content={{
            kind: 'markdown',
            content: {
              url: storyText(
                `${openMarkdown}\n\n### A deliberately long section\n\n${openMarkdown}\n\n${openMarkdown}`,
              ),
            },
            via: 'self',
          }}
          nodeSize={longOpen ? openFrame : closedFrame}
          stageClassName="inv-resource-node-stage--large"
        />
      </section>
    </div>
  );
};
OpenAndClose.meta = { iframed: true };

/**
 * An Open Reference Resource is drawn by its plugin (ADR 0070, ADR 0142): it
 * embeds its Target, Strategies, through the host's embedding, under its own
 * Title, and its Open and Close are its Map content, changed from its rail.
 */
export const OpenReference: Story = () => {
  const [open, setOpen] = useState(true);
  const commitMap = (next: JsonValue): Promise<Answer> => {
    setOpen(referenceMapContentSchema.parse(next).open);
    return Promise.resolve('completed');
  };
  return (
    <div className="p-8">
      <CanvasResourceNodeSpecimen
        resourceId={resourceIds.openingReference}
        openOperationEnabled={false}
        mapContent={{ open }}
        commitMap={commitMap}
        nodeSize={open ? openFrame : closedFrame}
        stageClassName="inv-resource-node-stage--large"
      />
    </div>
  );
};
OpenReference.storyName = 'Open Reference Resource';
OpenReference.meta = { iframed: true };

/**
 * An Image Resource is its picture (ADR 0106, ADR 0142), drawn whole into the
 * rect it is given at any size and never cropped, named by its Title and with
 * no drawn Title. Each is the image Space's Harbour, which is in no Graph and
 * so drawn in no Graph's colour. Four specimens at one canvas
 * unit per pixel: a 400×300 picture at rest, which has no border; the same picture selected, which the
 * canvas strokes; the picture in a wider, shorter rect, which it fits whole;
 * and a URL that does not load.
 */
/** The stored picture the Image Resource story draws, which its asset store resolves to the tracked file. */
const HARBOUR_REF = '/assets/fZoCiTSlSs9w9S87nrFeaOkPdKB4wvFrbWfaMn23ZOs';
/** A stored picture the story's asset store resolves to a URL that does not load. */
const MISSING_REF = '/assets/MISSINGpictureMISSINGpictureMISSINGpicture0';

/** The catalogue's asset store: Harbour from the tracked file, and nothing else. */
const imageStoryAssets = {
  url: (ref: string) => (ref === HARBOUR_REF ? harbour : '/missing-picture.png'),
  read: () => Promise.resolve({ refused: 'The catalogue reads no asset.' }),
};

export const ImageResource: Story = () => {
  const sizedToPicture = { width: 400, height: 300 };
  return (
    <PluginAssetsProvider value={imageStoryAssets}>
      <div className="flex flex-wrap items-start gap-8 p-8">
        <section aria-label="At rest" className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">400×300, at rest</p>
          <CanvasResourceNodeSpecimen
            title="Harbour"
            kind="image"
            drawn={imageReferenceMap}
            resourceId={imageReferenceIds.harbour}
            picture={HARBOUR_REF}
            openOperationEnabled={false}
            nodeSize={sizedToPicture}
            zoom={1}
            stageClassName="inv-resource-node-stage--large"
          />
        </section>
        <section aria-label="Selected" className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">400×300, selected</p>
          <CanvasResourceNodeSpecimen
            title="Harbour, selected"
            kind="image"
            drawn={imageReferenceMap}
            resourceId={imageReferenceIds.harbour}
            picture={HARBOUR_REF}
            openOperationEnabled={false}
            selected
            nodeSize={sizedToPicture}
            zoom={1}
            stageClassName="inv-resource-node-stage--large"
          />
        </section>
        <section aria-label="Wider" className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">400×300 in a wider, shorter rect</p>
          <CanvasResourceNodeSpecimen
            title="Harbour, wider"
            kind="image"
            drawn={imageReferenceMap}
            resourceId={imageReferenceIds.harbour}
            picture={HARBOUR_REF}
            openOperationEnabled={false}
            nodeSize={{ width: 600, height: 200 }}
            zoom={1}
            stageClassName="inv-resource-node-stage--large"
          />
        </section>
        <section aria-label="Failed image" className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">a URL that does not load</p>
          <CanvasResourceNodeSpecimen
            title="Missing"
            kind="image"
            drawn={imageReferenceMap}
            resourceId={imageReferenceIds.harbour}
            picture={MISSING_REF}
            openOperationEnabled={false}
            nodeSize={sizedToPicture}
            zoom={1}
            stageClassName="inv-resource-node-stage--large"
          />
        </section>
      </div>
    </PluginAssetsProvider>
  );
};
ImageResource.storyName = 'Image Resource';
ImageResource.meta = { iframed: true };

const imageReferenceMap: DrawnMap = {
  space: imageReferenceSpace,
  mapId: requireDefaultMap(imageReferenceSpace),
};

/**
 * A Reference Resource whose Target is an Image Resource is that picture,
 * read-only (ADR 0070, ADR 0106, ADR 0142): named by its own Title, which its
 * rail renames, with Close and no Replace, even where the picture does not
 * load. Both Resources are in a Space that holds their Image Resource Targets,
 * so what each draws is its Target, embedded by the host. Each is sized to the
 * Target's 400×300 picture.
 */
export const OpenImageReference: Story = () => {
  const [open, setOpen] = useState(true);
  const commitMap = (next: JsonValue): Promise<Answer> => {
    setOpen(referenceMapContentSchema.parse(next).open);
    return Promise.resolve('completed');
  };
  const [title, setTitle] = useState('Harbour, again');
  const commitTitle = (next: string): Promise<Answer> => {
    setTitle(next);
    return Promise.resolve('completed');
  };
  const sizedToPicture = { width: 400, height: 300 };
  return (
    <div className="flex flex-wrap items-start gap-8 p-8">
      <section aria-label="Image Target" className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground">a Reference Resource to a 400×300 picture</p>
        <CanvasResourceNodeSpecimen
          drawn={imageReferenceMap}
          resourceId={imageReferenceIds.harbourReference}
          openOperationEnabled={false}
          mapContent={{ open }}
          commitMap={commitMap}
          title={title}
          commitTitle={commitTitle}
          nodeSize={open ? sizedToPicture : closedFrame}
          zoom={1}
          stageClassName="inv-resource-node-stage--large"
        />
      </section>
      <section aria-label="Failed image Target" className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground">its Target's picture does not load</p>
        <CanvasResourceNodeSpecimen
          drawn={imageReferenceMap}
          resourceId={imageReferenceIds.missingReference}
          openOperationEnabled={false}
          mapContent={{ open: true }}
          nodeSize={sizedToPicture}
          zoom={1}
          stageClassName="inv-resource-node-stage--large"
        />
      </section>
    </div>
  );
};
OpenImageReference.storyName = 'Open Image Reference Resource';
OpenImageReference.meta = { iframed: true };

const ARCHITECTURE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const ARCHITECTURE: Resource = {
  id: ARCHITECTURE_ID,
  title: 'Architecture',
  kind: 'space',
  content: {
    spaceId: uuidSchema.parse('00000000-0000-4000-8000-000000000020'),
    map: uuidSchema.parse('00000000-0000-4000-8000-000000000021'),
    graph: uuidSchema.parse('00000000-0000-4000-8000-000000000022'),
  },
};
const CONTAINING_MAP: Map = {
  id: uuidSchema.parse('00000000-0000-4000-8000-000000000003'),
  title: 'Collection 1',
  kind: 'positioned',
  positions: { [ARCHITECTURE_ID]: { x: 0, y: 0 } },
  graphs: [
    { id: uuidSchema.parse('00000000-0000-4000-8000-000000000004'), title: 'Overview', edges: [] },
  ],
};

/**
 * Enter is the Space Resource's kind command (ADR 0073, ADR 0068): it sits on the
 * rail whether the Resource is Open or Closed, and activating it is the crossing.
 *
 * The production `PluginResource` is the host; the application proof is
 * `enter-space-resource.test.tsx` and `space-resource.spec.ts`.
 */
export const EnterSpace: Story = () => {
  const [entered, setEntered] = useState(false);
  return (
    <div className="p-8" style={resourceSizeVars}>
      <PluginResource
        resourceId={ARCHITECTURE_ID}
        kind="space"
        title={{ title: 'Architecture', readOnly: true, onReturnFocus: () => undefined }}
        content={ARCHITECTURE.content}
        mapContent={{ open: false }}
        outline="rectangle"
        readOnly={false}
        operations={{ kind: 'space' }}
        state="selected"
        entityActions={[
          [
            {
              id: 'enter',
              label: 'Enter',
              onSelect: () => {
                setEntered(true);
                return 'done';
              },
            },
          ],
        ]}
        graphColor="#35d6c3"
      />
      <p className="mt-3 text-xs text-muted-foreground" data-testid="enter-report">
        {entered ? 'Entered Architecture.' : 'Not entered.'}
      </p>
    </div>
  );
};
EnterSpace.storyName = 'Enter Space';
EnterSpace.meta = { iframed: true };

/**
 * Independently opening the Space a Space Resource shows is a link to that
 * Space's own address (ADR 0068). The production menu is `spaceEntityActions`;
 * the application proof is `resource-rail-actions.test.tsx` and `space-resource.spec.ts`.
 */
export const OpenIndependently: Story = () => {
  const [opened, setOpened] = useState<ProductDestination | null>(null);
  const entityActions = spaceEntityActions({
    spaceId: uuidSchema.parse('00000000-0000-4000-8000-000000000001'),
    spaceTitle: 'Home',
    onCopy: () => true,
    onOpenIndependently: (destination) => {
      setOpened(destination);
      return true;
    },
    onRename: null,
  })({ kind: 'resource', resource: ARCHITECTURE, map: CONTAINING_MAP });
  return (
    <div className="p-8" style={resourceSizeVars}>
      <PluginResource
        resourceId={ARCHITECTURE_ID}
        kind="space"
        title={{ title: 'Architecture', readOnly: true, onReturnFocus: () => undefined }}
        content={ARCHITECTURE.content}
        mapContent={{ open: false }}
        outline="rectangle"
        readOnly={false}
        operations={{ kind: 'space' }}
        state="selected"
        graphColor="#35d6c3"
        entityActions={entityActions}
      />
      <p className="mt-3 text-xs text-muted-foreground" data-testid="independent-open-report">
        {opened?.kind === 'space' ? `Sent space ${opened.spaceId} to a new tab.` : 'Not sent.'}
      </p>
    </div>
  );
};
OpenIndependently.storyName = 'Open independently';
OpenIndependently.meta = { iframed: true };

/**
 * A Resource's actions menu, reached from its rail control or a right click on
 * the Resource itself. The commands are production's own `spaceEntityActions`
 * over the fixture Space's real ids; the copy is recorded rather than written to
 * the clipboard, and the pressed item confirms as it does over a clipboard that
 * accepted the link. The application proof is `editing.spec.ts`.
 */
export const RailActions: Story = () => {
  const [copied, setCopied] = useState<string | null>(null);
  const firstMap = authoredSpace.maps[0];
  if (firstMap === undefined) throw new Error('RailActions fixture requires an authored Map');
  const actions = spaceEntityActions({
    spaceId: authoredSpace.id,
    spaceTitle: authoredSpace.title,
    onCopy: (destination) => {
      setCopied(productDestinationPath(destination));
      return true;
    },
    onOpenIndependently: null,
    onRename: null,
  });
  return (
    <div className="p-8" style={resourceSizeVars}>
      <div className="flex flex-wrap items-start gap-6">
        {authoredSpace.resources.slice(0, 2).map((resource, index) => (
          <PluginResource
            key={resource.id}
            resourceId={resource.id}
            kind={resource.kind}
            title={{ title: resource.title, readOnly: true, onReturnFocus: () => undefined }}
            content={resource.content}
            mapContent={resolvedMapContent(resource.kind, undefined)}
            outline="rectangle"
            readOnly={false}
            operations={{ kind: resource.kind }}
            state={index === 1 ? 'selected' : 'rest'}
            graphColor="#ffc53d"
            entityActions={actions({ kind: 'resource', resource, map: firstMap })}
          />
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground" data-testid="copy-report">
        {copied === null ? 'Nothing copied.' : `Copied ${copied}`}
      </p>
    </div>
  );
};
RailActions.storyName = 'Rail actions';
RailActions.meta = { iframed: true };
