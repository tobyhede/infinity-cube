import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { GraphHeadShape } from '@project/core';
import { DropdownMenuItem } from './components/dropdown-menu';
import { ChoiceMenu, ChoiceMenuTrigger, type ChoiceMenuChoice } from './ChoiceMenu';
import { GraphLegendMark } from './GraphLegendMark';
import type { GraphAppearance } from './graph-color';
import { ToolbarButton, ToolbarGroup } from './components/toolbar';
import { MapMenuActions, GraphMenuActions } from './IdentityMenuActions';
import { MapIcon, EditIcon, GraphIcon } from './icons';
import { InlineTitleEditor } from './InlineTitleEditor';
import type { PaletteColorEntry } from './PaletteColorPicker';

/** One entity a Space Resource's selectors can be pointed at, named as an author reads it. */
export interface CanvasSpaceResourceChoice {
  readonly id: string;
  readonly title: string;
}

/**
 * A Graph a Space Resource can select, carrying the colour and head shape its
 * row is marked in, resolved together through `graphAppearance`.
 */
export interface CanvasSpaceResourceGraphChoice
  extends CanvasSpaceResourceChoice, GraphAppearance {}

/**
 * The commands on an Open Space Resource rail, in one shape for the Map and
 * the Graph this Resource selects — the verbs the Dock spends on its own, over
 * the target Space.
 *
 * Rename, New and Delete are each one field: the press, or `null` where the
 * command is unavailable. The application answers each from one authoring
 * capability, so the row's unavailable treatment and what it invokes cannot
 * disagree.
 *
 * **What the rail says, and what it does not.** A refused rename answers the
 * sentence that holds the draft open, which is the editor's own treatment. A
 * refused creation or deletion answers nothing here: the containing canvas's
 * command outcomes say it as a notice, and a second sentence on the rail
 * would outlive the notice's dismissal.
 */
export interface CanvasSpaceResourceCommands {
  readonly onRename: ((title: string) => string | null) | null;
  /**
   * Create an empty Map or Graph, resolving whether the caret continues in its
   * name — which is what keeps the menu from taking the caret back on close.
   */
  readonly onCreate: ((renameScope: string) => Promise<boolean>) | null;
  /**
   * Ask before deleting. Where the caret returns when the question closes is
   * the application's; the control that disclosed the row is offered as the
   * fallback for when the element that held the caret is gone.
   */
  readonly onDelete: ((focusFallback: () => HTMLElement | null) => void) | null;
  readonly onCopyLink: () => Promise<string | null>;
}

/**
 * A Graph's commands: the shared ones, and how its Edges are drawn — its
 * colour and head shape — which a Map does not carry.
 */
export interface CanvasSpaceResourceGraphCommands
  extends CanvasSpaceResourceCommands, GraphAppearance {
  readonly colors: readonly PaletteColorEntry[];
  readonly onRecolor: ((color: string) => void) | null;
  readonly onChangeHeadShape: ((headShape: GraphHeadShape) => void) | null;
}

/** How a Graph's Edges are drawn, with the commands that change it. */
type GraphAppearanceControls = Pick<
  CanvasSpaceResourceGraphCommands,
  'color' | 'colors' | 'onRecolor' | 'headShape' | 'onChangeHeadShape'
>;

/**
 * The two choices an Open Space Resource publishes, and what is available to make
 * them from.
 *
 * One interface rather than four loose props, because the four move together:
 * the Graphs on offer are the selected Map's, so a caller that changed the
 * Map without changing the list beside it would be offering Graphs from a
 * Map this Resource no longer shows. Which Maps and Graphs exist is the target
 * Space's business and neither is derived here.
 */
export interface CanvasSpaceResourceSelection {
  readonly onEditingChange?: (editing: boolean) => void;
  readonly mapCommands?: CanvasSpaceResourceCommands;
  readonly graphCommands?: CanvasSpaceResourceGraphCommands;
  readonly maps: readonly CanvasSpaceResourceChoice[];
  readonly graphs: readonly CanvasSpaceResourceGraphChoice[];
  /** The selected Map, or `null` where the Resource selects none. */
  readonly mapId: string | null;
  readonly graphId: string | null;
  readonly onMapChange: (mapId: string) => void;
  readonly onGraphChange: (graphId: string) => void;
  /**
   * Why the Map this Resource shows can be neither changed nor deleted now,
   * while its Graph still can: set, both are drawn unavailable with it.
   */
  readonly mapReason?: string | undefined;
  /**
   * The selections are read but cannot be changed right now.
   *
   * Distinct from an absent selection, which means the target Space has not
   * been read yet: a canvas that has withdrawn authoring — the Space is
   * presenting, say — still knows perfectly well which Map
   * and Graph this Resource selects, and a Resource that said otherwise would be
   * reporting a wait that had already ended.
   */
  readonly disabled?: boolean;
}

/**
 * What {@link SpaceResourceSelectors} needs to draw Map and Graph on a Space
 * Resource rail, minus portal Read/Edit which stays on the drawn Resource.
 *
 * The shape the application's Space Resource rail renders
 * (`build-space-resource-rail.tsx`) — the Dock's identical-looking
 * clusters are a different operation over the same primitive and are not
 * built from this type (`docs/requirements/ui.md` UI-6, `command-surface-sharing.test.ts`).
 */
export interface SpaceResourceSelectorsProps extends CanvasSpaceResourceSelection {
  readonly onReport: (message: string | null) => void;
}

/**
 * Map and Graph kind commands extend the Resource's one rail toolbar.
 * They share the Dock's clusters and choices while writing this Resource's selection.
 */
export function SpaceResourceSelectors({
  onEditingChange,
  onReport,
  mapCommands,
  graphCommands,
  maps,
  graphs,
  mapId,
  graphId,
  onMapChange,
  onGraphChange,
  mapReason,
  disabled,
}: SpaceResourceSelectorsProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onEditingChange?.(renaming !== null || busy);
    return () => onEditingChange?.(false);
  }, [renaming, busy, onEditingChange]);
  return (
    <>
      <SpaceResourceSelector
        label="Map"
        commands={mapCommands}
        onBusy={setBusy}
        renaming={renaming === 'Map'}
        onRenaming={(editing) => setRenaming(editing ? 'Map' : null)}
        onReport={onReport}
        icon={<MapIcon />}
        testId="space-resource-map"
        choices={maps}
        chosen={mapId}
        disabled={disabled === true || busy}
        reason={mapReason}
        onChoose={onMapChange}
      />
      <SpaceResourceSelector
        label="Graph"
        commands={graphCommands}
        appearance={graphCommands}
        onBusy={setBusy}
        renaming={renaming === 'Graph'}
        onRenaming={(editing) => setRenaming(editing ? 'Graph' : null)}
        onReport={onReport}
        icon={<GraphIcon size={14} />}
        testId="space-resource-graph"
        choices={graphs.map(({ id, title, color, headShape }) => ({
          id,
          title,
          icon: <GraphLegendMark color={color} headShape={headShape} />,
        }))}
        chosen={graphId}
        disabled={disabled === true || busy}
        onChoose={onGraphChange}
      />
    </>
  );
}

interface SpaceResourceSelectorProps {
  readonly onBusy: (busy: boolean) => void;
  readonly commands: CanvasSpaceResourceCommands | undefined;
  /** How a Graph's Edges are drawn, and the commands that change it; a Map has none. */
  readonly appearance?: GraphAppearanceControls | undefined;
  readonly renaming: boolean;
  readonly onRenaming: (editing: boolean) => void;
  readonly onReport: (message: string | null) => void;
  readonly label: string;
  readonly icon: ReactNode;
  readonly testId: string;
  /** Each row's own mark rides on its choice: a Graph's legend mark, and nothing on a Map. */
  readonly choices: readonly ChoiceMenuChoice<string>[];
  readonly chosen: string | null;
  /** Authoring is withdrawn from this canvas; the selection itself is known. */
  readonly disabled: boolean;
  /** Why another choice, and Delete of this one, cannot run now. */
  readonly reason?: string | undefined;
  readonly onChoose: (id: string) => void;
}

/**
 * One of the two, so the Map and the Graph cannot drift apart in treatment,
 * labelling or keyboard behaviour.
 *
 * The shared `ChoiceMenu` (ADR 0050): the labelled list, the mark on the member
 * this Resource selects, arrow navigation, type-ahead, the menu's own
 * `menu`/`menuitemradio` pairing and dismissal are all the primitive's, and none
 * of them is restated here. **The operation is not shared and must not be** —
 * this list writes which Map *this Resource* shows into the Resource, where the
 * Dock's identical-looking list moves the canvas the author is standing on.
 * Both arrive from the caller for exactly that reason.
 *
 * Three attributes are this Resource's and are supplied from here.
 *
 * `nokey` on the trigger and on the popup. React Flow subscribes its live
 * Space-key pan activation on the document and excludes a target through a
 * `.nokey` ancestor; a `button` is not one of its own native exclusions, so a
 * trigger sitting on a canvas Resource would pan the canvas instead of opening its
 * list, and the popup — portalled out of the Resource entirely — is outside the
 * canvas's own guard. `nodrag nopan` are the same pair every other in-Resource
 * control carries, so a press on the trigger does not drag the Resource out from
 * under it.
 *
 * An empty list disables the trigger rather than opening onto nothing, and the
 * trigger says which set is empty. A Space with no Graphs is an ordinary entity
 * to reference, and a control that opens onto an empty list says "look again"
 * where an unavailable one says "there are none". A canvas that has withdrawn
 * authoring disables it the same way, and for the reason it still draws the
 * selection at all: which Map this Resource shows is known, and only changing it
 * is unavailable.
 *
 * The trigger resolves the selected id against this list itself: the popup is
 * unmounted while closed, so nothing has registered a title at the moment the
 * trigger first has to display one.
 */
function SpaceResourceSelector({
  onBusy,
  commands,
  appearance,
  renaming,
  onRenaming,
  onReport,
  label,
  icon,
  testId,
  choices,
  chosen,
  disabled,
  reason,
  onChoose,
}: SpaceResourceSelectorProps) {
  const selected = choices.find((choice) => choice.id === chosen);
  const renameScope = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const movedCaret = useRef(false);
  const returningFocus = useRef(false);
  useEffect(() => {
    if (renaming || !returningFocus.current) return;
    returningFocus.current = false;
    triggerRef.current?.focus();
  }, [renaming]);
  const endRename = () => {
    onRenaming(false);
  };
  const endRenameReturningFocus = () => {
    returningFocus.current = true;
    endRename();
  };
  // One answer per command: a withdrawn rail, or a command the application
  // answered unavailable, offers nothing to press.
  const rename = disabled || selected === undefined ? null : (commands?.onRename ?? null);
  const create = disabled ? null : (commands?.onCreate ?? null);
  const remove = disabled ? null : (commands?.onDelete ?? null);
  const recolor = disabled ? null : (appearance?.onRecolor ?? null);
  const changeHeadShape = disabled ? null : (appearance?.onChangeHeadShape ?? null);
  const renameItem = (
    <DropdownMenuItem
      className="gap-2"
      disabled={rename === null}
      onClick={() => {
        movedCaret.current = true;
        onRenaming(true);
      }}
    >
      <EditIcon />
      Rename
    </DropdownMenuItem>
  );
  const onCreate =
    create === null
      ? null
      : () => {
          // The application requests creation's continuation; keep the menu
          // from restoring focus while its adapter waits for the new name.
          movedCaret.current = label === 'Map';
          onBusy(true);
          void create(renameScope)
            .then((continued) => {
              // The containing canvas says the outcome; a sentence left on the
              // rail from an earlier command no longer describes it.
              onReport(null);
              movedCaret.current = continued;
            })
            .catch(() => {
              movedCaret.current = false;
            })
            .finally(() => {
              onBusy(false);
            });
        };
  const onDelete =
    remove === null
      ? null
      : () => {
          // The containing canvas says the outcome; a sentence left on the
          // rail from an earlier command no longer describes it.
          onReport(null);
          remove(() => triggerRef.current);
        };
  const commonCommands = {
    title: selected?.title ?? `No ${label}`,
    renameItem,
    onCopyLink: () => {
      if (commands === undefined) return;
      void commands.onCopyLink().then((refusal) => onReport(refusal ?? 'Link copied.'));
    },
  };
  return (
    <ToolbarGroup aria-label={label} className="min-w-0">
      {label === 'Map' && commands !== undefined && (
        <button
          type="button"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          data-continuation-control="map-name"
          data-continuation-scope={renameScope}
          data-continuation-subject={chosen}
          disabled={rename === null}
          onClick={() => onRenaming(true)}
        />
      )}
      {renaming && commands !== undefined && selected !== undefined && (
        <InlineTitleEditor
          title={selected.title}
          label={`${label} name`}
          variant="header"
          className="nokey nodrag nopan"
          onComplete={(title) => {
            // A rename withdrawn while its editor was open closes it, as an
            // unavailable rename does wherever it is invoked.
            const refusal = commands.onRename === null ? null : commands.onRename(title);
            if (refusal === null) endRename();
            return refusal;
          }}
          onCancel={endRename}
          onReturnFocus={endRenameReturningFocus}
        />
      )}
      <ChoiceMenu<string>
        label={`${label}s`}
        choices={choices}
        chosen={chosen}
        onChoose={(id) => {
          if (reason === undefined) onChoose(id);
        }}
        unavailableReason={reason}
        open={menuOpen}
        onOpenChange={setMenuOpen}
        className="nokey w-64"
        restoresFocusOnClose={() => !movedCaret.current}
        trigger={
          <ChoiceMenuTrigger
            ref={triggerRef}
            render={<ToolbarButton size={renaming ? 'icon' : 'compact'} />}
            onClick={(event) => {
              event.stopPropagation();
              movedCaret.current = false;
            }}
            onPointerDown={(event) => event.stopPropagation()}
            data-testid={testId}
            className="canvas-resource__space-choice nokey nodrag nopan"
            aria-label={selected === undefined ? `${label}: none` : `${label}: ${selected.title}`}
            title={`Choose the ${label} this Space Resource shows`}
            disabled={disabled || choices.length === 0}
            icon={icon}
            name={renaming ? undefined : (selected?.title ?? `No ${label}`)}
          />
        }
      >
        {commands !== undefined &&
          (appearance !== undefined ? (
            <GraphMenuActions
              {...commonCommands}
              onCreate={onCreate}
              onDelete={onDelete}
              color={appearance.color}
              colors={appearance.colors}
              onRecolor={
                recolor === null
                  ? null
                  : (color) => {
                      recolor(color);
                      setMenuOpen(false);
                    }
              }
              headShape={appearance.headShape}
              onChangeHeadShape={
                changeHeadShape === null
                  ? null
                  : (headShape) => {
                      changeHeadShape(headShape);
                      setMenuOpen(false);
                    }
              }
            />
          ) : (
            <MapMenuActions
              {...commonCommands}
              onCreate={onCreate}
              onDelete={onDelete}
              deleteReason={reason}
            />
          ))}
      </ChoiceMenu>
    </ToolbarGroup>
  );
}
