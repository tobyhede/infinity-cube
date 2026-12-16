import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Box, Check, Pencil } from 'lucide-react';
import { titleName, type Answer, type Kept } from '@project/resource-api/domain';
import {
  CloseIcon,
  definePluginView,
  OpenIcon,
  Rail,
  refusalOf,
  Title,
  useRailBand,
  type Claim,
  type EmbedView,
  type Creation,
  type NewSpace,
  type PluginViewProps,
  type RailCommand,
} from '@project/resource-api/view';
import { selectView, spacePlugin, viewOf, type SpaceContent, type SpaceMapContent } from './domain';

/**
 * The Space plugin's view (ADR 0068, ADR 0142). Closed, it draws its Title and
 * its glyph and requests nothing. Open, it draws the Map it selects through the
 * host's Map embedding, with its Title below; the embedding draws the Map and
 * Graph chooser, the shown Space's own authoring and its links, and writes a
 * choice through `select`, this plugin's own content commit. Its rail is its
 * own: Open, Close, and Edit, which takes a Claim and passes it to the
 * embedding so the Map is authored in place until Done releases it. Done is
 * drawn unavailable while a source edit is open in that Map (UI-109), and a
 * choice of another Map, which would unmount that edit's drawing, is refused.
 * Close is drawn unavailable, with the host's reason, while the host withholds
 * the Map content commit only for now.
 */

const FILL: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
};

/** The Space glyph's place on a Closed face: in the band, at its right. */
const GLYPH: CSSProperties = { position: 'absolute', top: 8, right: 8, lineHeight: 0 };

/** Refused: a choice of another Map that names none of its Graphs. */
const GRAPH_REQUIRED = { refused: 'Choose a Graph on that Map.' } as const satisfies Answer;

/** Refused: a choice of another Map while a source edit is open in the one shown. */
const EDIT_IN_MAP = {
  refused: 'Finish the edit in this Map before choosing another Map.',
} as const satisfies Answer;

function SpacePluginView({ surface }: PluginViewProps<SpaceContent, SpaceMapContent>) {
  const name = titleName(surface.title.value);
  const open = surface.map.value.open;
  const commitMap = surface.map.commit;
  const mapUnavailable = surface.map.unavailable;
  const commitContent = surface.content.commit;
  const takeClaim = surface.claim;
  const { Embed, sourceEditInside = false } = surface;
  const [held, setHeld] = useState<Claim | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const railBand = useRailBand();

  // The Claim is released whenever it stops being held: on Done, on Close, on
  // unmounting, and when Closed from outside, as by another author's Close,
  // since a Closed face draws no Done. The host completes the release.
  if (!open && held !== null) setHeld(null);
  useEffect(() => {
    if (held === null) return;
    return () => {
      held.release();
    };
  }, [held]);

  // Keyed by the values, not by the parsed content's identity, which the host
  // may mint afresh each render: what the embedding is asked for changes only
  // when the selection does.
  const selected = viewOf(surface.content.value);
  const { spaceId, graph, framing } = selected;
  const mapId = selected.map;
  const centreX = framing?.centreX;
  const centreY = framing?.centreY;
  const zoom = framing?.zoom;
  const view = useMemo(
    (): EmbedView => ({
      map: mapId,
      graph,
      framing:
        centreX === undefined || centreY === undefined || zoom === undefined
          ? undefined
          : { centreX, centreY, zoom },
    }),
    [mapId, graph, centreX, centreY, zoom],
  );
  // The view it keeps is always shown, so it is always passed. With its own
  // content commit, the embedding's chooser writes a choice through it, so
  // what withdraws the commit withdraws the choice (ADR 0142).
  const select = useMemo(
    (): Kept<EmbedView> => ({
      value: view,
      commit:
        commitContent === undefined
          ? undefined
          : (next) => {
              if (sourceEditInside && next.map !== mapId) return Promise.resolve(EDIT_IN_MAP);
              // A choice naming no Graph keeps the Graph only on the same Map;
              // on another Map there is no Graph to keep.
              const chosen = next.graph ?? (next.map === mapId ? graph : undefined);
              if (chosen === undefined) return Promise.resolve(GRAPH_REQUIRED);
              return commitContent(
                selectView(
                  { spaceId, map: mapId, graph, framing: view.framing },
                  { spaceId, map: next.map, graph: chosen, framing: next.framing },
                ),
              );
            },
    }),
    [commitContent, view, spaceId, mapId, graph, sourceEditInside],
  );

  const commands = useMemo((): readonly RailCommand[] => {
    const editing: RailCommand[] = !open
      ? []
      : held !== null
        ? [
            {
              kind: 'action',
              // Edit's own id: one control toggled, so the focus stays on it.
              id: 'edit',
              label: `Done editing Resource ${name}`,
              icon: <Check size={14} />,
              disabled: sourceEditInside,
              run: () => setHeld(null),
            },
          ]
        : takeClaim === undefined
          ? []
          : [
              {
                kind: 'action',
                id: 'edit',
                label: `Edit Resource ${name}`,
                icon: <Pencil size={14} />,
                run: () => {
                  const taken = takeClaim();
                  if (taken !== undefined) setHeld(taken);
                },
              },
            ];
    if (commitMap === undefined && mapUnavailable === undefined) return editing;
    const toggle = (next: SpaceMapContent) => {
      if (commitMap === undefined) return;
      void commitMap(next).then((answer) => setRefusal(refusalOf(answer)));
    };
    const availability =
      commitMap === undefined ? { disabled: true, description: mapUnavailable } : {};
    // Open and Close are one command whose name swaps, so a keyboard author's
    // focus stays on it across both.
    return [
      ...editing,
      open
        ? {
            kind: 'action',
            id: 'open-close',
            label: `Close Resource ${name}`,
            icon: <CloseIcon />,
            ...availability,
            run: () => toggle({ open: false }),
          }
        : {
            kind: 'action',
            id: 'open-close',
            label: `Open Resource ${name}`,
            icon: <OpenIcon />,
            ...availability,
            run: () => toggle({ open: true }),
          },
    ];
  }, [commitMap, mapUnavailable, open, name, held, takeClaim, sourceEditInside]);

  return (
    <div
      // Closed, the Title sits at the foot of the rect, as every Closed
      // Resource's does.
      style={open ? FILL : { ...FILL, justifyContent: 'flex-end' }}
      data-open={open}
    >
      {open ? (
        <>
          <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
            <Embed space={spaceId} select={select} claim={held ?? undefined} />
          </div>
          <div style={{ padding: '4px 12px 8px' }} data-testid="space-resource-footer">
            <Title />
          </div>
        </>
      ) : (
        <>
          <div style={{ padding: `${railBand}px 12px 8px`, minHeight: 0 }}>
            <Title />
          </div>
          {/* What it is, in the band along the top, as every Closed Resource
              draws its kind glyph; an Open one draws none. */}
          <span role="img" aria-label={spacePlugin.name} style={GLYPH}>
            <Box size={14} aria-hidden />
          </span>
        </>
      )}
      {refusal !== null && (
        <p role="alert" style={{ margin: 0, padding: '0 12px', fontSize: 12 }}>
          {refusal}
        </p>
      )}
      <Rail commands={commands} />
    </div>
  );
}

/**
 * The Space glyph: the cube every list draws a Space with, so a Space Resource
 * reads as the Space it shows. Drawn a little larger and heavier than the
 * Box it is made of, so its isometric silhouette reads as the same size as a
 * square glyph on lightened chrome; the stroke is divided back out by the
 * scale, so the correction changes the silhouette and not the weight.
 */
function SpaceGlyph({ size = 14 }: { readonly size?: number | undefined }) {
  const view = 24;
  const stroke = 2.25;
  const scale = (view - stroke) / 20;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${view} ${view}`}
      fill="none"
      aria-hidden="true"
      data-icon="space"
    >
      <g transform={`translate(12 12) scale(${scale}) translate(-12 -12)`}>
        <Box size={view} strokeWidth={stroke / scale} />
      </g>
    </svg>
  );
}

/** The content showing a Space on the Map and Graph it opens on, unframed. */
const showing = (space: NewSpace): SpaceContent => ({
  spaceId: space.spaceId,
  map: space.map,
  graph: space.graph,
});

/**
 * Create Space Resource (ADR 0074): one press on the Command Dock, one
 * Resource and the new Space it shows, which it asks the host for and names in
 * its content. The host names both alike.
 */
const createWithNewSpace: Creation<SpaceContent> = {
  from: 'dock',
  // It names what died. A Space Resource's placement is optimistic (ADR
  // 0089), so the author may be typing into the Resource when the lifecycle
  // answers, and this title makes a Resource vanishing from under the caret
  // legible.
  notCreated: 'Space not created',
  run: async (host) => {
    await host.create([{ newSpace: true, contentFor: showing }]);
  },
};

/**
 * A Space chosen from the Resources list, pressed or dragged: a Space Resource
 * showing it, titled as the Space is, on the Map and Graph it opens on when the
 * Resource is made (ADR 0079).
 */
const createFromSpace: Creation<SpaceContent> = {
  from: 'spaces',
  run: async (host, space) => {
    await host.create([{ title: space.title, contentFor: showing }]);
  },
};

export const spacePluginView = definePluginView(spacePlugin, {
  View: SpacePluginView,
  Glyph: SpaceGlyph,
  creates: [createWithNewSpace, createFromSpace],
});
