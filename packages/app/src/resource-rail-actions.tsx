import { protectionReason } from './resource-deletion';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  kindFlags,
  spaceSelection,
  titleName,
  type Map as SpaceMap,
  type Resource,
  type ResourceId,
} from '@project/core';
import type { Space } from '@project/graph';
import {
  DeleteIcon,
  EnterSpaceIcon,
  PresentIcon,
  FullViewIcon,
  RemoveFromMapIcon,
  ResourceKindIcon,
  type EntityActionGroup,
  type EntityActionOutcome,
} from '@project/ui';
import type { AuthoringAvailability } from './authoring-availability';
import type { ComposedApp } from './compose-app';
import { isOpenIndependently, type SpaceEntity } from './entity-actions';
import type { OpenSpaces } from './open-spaces';
import { railOfferings } from './rail-offerings';
import { RESOURCE_CREATIONS } from './resource-placement';
import {
  ABSENT,
  bindCommand,
  REMOVE_SELECTION,
  selectedAlongside,
  type BoundCommand,
} from './canvas-commands';
import { removeFromMapAsking } from './map-removal';
import { railFocusFallback, railRemovalFocusFallback } from './rail-focus';
import { referenceTerminal } from './authoring-refusal';
import { bindingOf } from './key-bindings';
import { shortcutOf } from './shortcut-sheet';

/** A creation a Resource's rail offers on it, as a plugin declares one from a Resource (ADR 0142). */
export interface RailCreation {
  readonly kind: string;
  /** What the command is called, as its plugin declares it. */
  readonly label: string;
  readonly run: () => EntityActionOutcome;
}

export interface ResourceRailCommands {
  /** The creations offered on this Resource, as Create Reference is, or `null` while no Resource may be added. */
  readonly createFrom: readonly RailCreation[] | null;
  /** Remove from Map: the command Delete and Backspace run, bound to this Resource. */
  readonly removeFromMap: BoundCommand;
  readonly removeReason?: string | undefined;
  readonly deleteReason?: string | undefined;
  /** Arm Delete from Space's confirmation, or `null` while it is unavailable. */
  readonly deleteFromSpace: (() => void) | null;
  /** Enter a Space Resource's Space, or `null` without an open set to enter it in. */
  readonly enter: RailNavigation | null;
  /** Present the Active Graph from this Resource: the canvas's Present from here command. */
  readonly present: BoundCommand;
  /** Read this Resource in Full View: the canvas's command Space runs. */
  readonly fullView: BoundCommand;
}

/**
 * The Canvas commands a Resource's rail draws, bound to that Resource by the
 * canvas that owns them: the rail offers each as its command answers, so the
 * item and the key cannot disagree. A rail drawn with none — a Map inside a
 * Space Resource — offers them as absent.
 */
export type CanvasRailCommands = Pick<ResourceRailCommands, 'fullView' | 'present'>;

const absent = (id: BoundCommand['id']): BoundCommand => ({
  id,
  availability: ABSENT,
  run: () => undefined,
});

const NO_CANVAS_COMMANDS: CanvasRailCommands = {
  fullView: absent('canvas.showFullView'),
  present: absent('canvas.presentFromHere'),
};

/**
 * A command's rail item fields: none while it is absent, disabled with its
 * reason while it is unavailable, and teaching its key only while the key
 * would answer, so a disabled item teaches no key.
 */
const commandItem = (command: BoundCommand) => {
  const { availability } = command;
  return availability.kind === 'absent'
    ? null
    : {
        shortcut: availability.kind === 'available' ? shortcutOf(bindingOf(command.id)) : undefined,
        disabled: availability.kind === 'unavailable',
        description: availability.kind === 'unavailable' ? availability.reason : undefined,
        onSelect: (): EntityActionOutcome => {
          command.run();
          return 'done';
        },
      };
};

/**
 * A rail command that navigates, carrying its own availability.
 *
 * Entering moves the canvas to another Space, so it is drawn from the
 * answer to leaving the Map (`AuthoringAvailability.leaveMap`) — the same answer the
 * Dock's navigation draws from — rather than offered and then refused by
 * `OpenSpaces.enter` (ADR 0112).
 */
export interface RailNavigation {
  readonly run: () => void;
  readonly available: boolean;
}

/**
 * What a Resource's own rail offers, in the order it draws it.
 *
 * The addresses are `spaceEntityActions`' answer and nothing else — the same
 * menu the Space's surface builds for the same entity, so a Resource's links
 * cannot come to mean different things on the two surfaces. What is added are
 * the commands that are the Resource's own: creating a Reference Resource from
 * it, removing it from the Map, and deleting it.
 *
 * Create Reference leads, then Connect to Resource, then the addresses, then
 * the two commands that leave the Resource behind sharing the trailing
 * destructive group. A Space
 * Resource's menu pairs Enter with Open in new tab ahead of its copy links.
 */
export function resourceRailGroups(
  resource: Resource,
  addresses: readonly EntityActionGroup[],
  connect: EntityActionGroup,
  commands: ResourceRailCommands,
): readonly EntityActionGroup[] {
  const { createFrom, removeFromMap, deleteFromSpace, enter, present, fullView } = commands;
  // A Resource no other may reference as its Target offers each creation
  // from it disabled, saying why, since what it creates references it, so
  // referencing stays a single hop (ADR 0113).
  const terminal = kindFlags(resource.kind).mayBeTarget ? null : referenceTerminal(resource.kind);
  const reference: readonly EntityActionGroup[] =
    createFrom === null || createFrom.length === 0
      ? []
      : [
          createFrom.map(({ kind, label, run }) => ({
            id: `create-${kind}`,
            label,
            disabled: terminal !== null,
            description: terminal ?? undefined,
            icon: <ResourceKindIcon kind={kind} decorative />,
            // **No `report`, and that is what closes the menu.** A reporting
            // item is held open to show its word (`EntityActionsMenu`), and
            // this command puts the caret in the new Resource's Title editor
            // on the canvas — a menu left up would intercept every pointer
            // event over it. A refusal takes the standing notice, which is
            // where ADR 0089 puts the outcome of a creation that completes on
            // activation.
            onSelect: run,
          })),
        ];
  const presentItem = commandItem(present);
  const fullViewItem = commandItem(fullView);
  // Seeing a Resource whole: reading it and presenting from it, which change
  // nothing in the Space.
  const presenting: EntityActionGroup = [
    ...(fullViewItem === null
      ? []
      : [{ id: 'full-view', label: 'Read in Full View', icon: <FullViewIcon />, ...fullViewItem }]),
    ...(presentItem === null
      ? []
      : [
          {
            id: 'present-from-here',
            label: 'Present from here',
            icon: <PresentIcon color="currentColor" />,
            ...presentItem,
          },
        ]),
  ];
  const removeItem = commandItem(removeFromMap);
  const leaving: EntityActionGroup = [
    ...(removeItem === null
      ? []
      : [
          {
            id: 'remove-from-map',
            label: 'Remove from Map',
            icon: <RemoveFromMapIcon />,
            ...removeItem,
            ...(commands.removeReason === undefined
              ? {}
              : { disabled: true, description: commands.removeReason, shortcut: undefined }),
          },
        ]),
    ...(deleteFromSpace === null
      ? []
      : [
          {
            id: 'delete-resource',
            ...(commands.deleteReason === undefined
              ? {}
              : { disabled: true, description: commands.deleteReason }),
            // The menu drawing this item is already named for its Resource.
            label: 'Delete from Space',
            icon: <DeleteIcon />,
            variant: 'destructive' as const,
            // **It asks, and the confirmation runs it.** Deleting a Resource is
            // not undoable in V1, and deleting a Space Resource can take the
            // Space it references and every Space below it that nothing else
            // references (ADR 0074). The dialog is drawn at the App root,
            // because the menu closes on the press and would take the question
            // with it — and the item carries no `report`, since a word swapped
            // in beside a dialog still asking would announce a deletion the
            // reader might yet cancel.
            onSelect: (): EntityActionOutcome => {
              deleteFromSpace();
              return 'done';
            },
          },
        ]),
  ];
  if (spaceSelection(resource) !== undefined) {
    // The Title edits in place on the drawn Resource; this menu authors neither
    // the Resource's name nor the target Space's.
    const links = addresses.flat();
    const entering: EntityActionGroup =
      enter === null
        ? []
        : [
            {
              id: 'enter',
              label: 'Enter',
              icon: <EnterSpaceIcon />,
              disabled: !enter.available,
              onSelect: () => {
                enter.run();
                return 'done';
              },
            },
          ];
    return [
      reference.flat(),
      connect,
      presenting,
      [...entering, ...links.filter((action) => isOpenIndependently(action.id))],
      links.filter((action) => !isOpenIndependently(action.id)),
      leaving,
    ];
  }
  return [
    ...reference,
    connect,
    ...(presenting.length > 0 ? [presenting] : []),
    ...addresses,
    ...(leaving.length > 0 ? [leaving] : []),
  ];
}

export interface ResourceRailInput {
  readonly space: Space;
  readonly map: SpaceMap;
  readonly entityActions: (entity: SpaceEntity) => readonly EntityActionGroup[];
  readonly availability: Pick<
    AuthoringAvailability,
    'addResource' | 'authorOnCanvas' | 'deleteResource' | 'leaveMap'
  >;
  readonly editingResourceBody: boolean;
  /** Run the creation of `kind` offered on `resource`. */
  readonly createFromResource: (kind: string, resource: Resource) => EntityActionOutcome;
  readonly spaces: OpenSpaces | null;
  /**
   * The id of the node the drawing draws for a Resource, which names its rail;
   * the Resource's own id on the canvas's own Map.
   */
  readonly nodeIdOf?: (resourceId: ResourceId) => string;
}

const ownId = (resourceId: ResourceId): string => resourceId;

/**
 * A Resource's rail menu, handed its Connect to Resource group and the Canvas
 * commands the canvas drawing it binds to it.
 */
export type ResourceRailActions = (
  resourceId: ResourceId,
  connect: EntityActionGroup,
  canvas?: CanvasRailCommands,
) => readonly EntityActionGroup[];

/**
 * The builder a Resource's rail draws its menu from.
 *
 * Remove from Map follows the canvas key's availability, Delete from Space
 * follows Delete Resource's, and a Space Resource's Enter follows navigation's
 * (`space-resource-enter-hold.test.tsx`). Opening a Resource withdraws neither: each gives
 * back the room the Open Resource held — `resource-rail-actions.test.tsx`
 * (`offers Remove from Map and Delete from Space while the Resource is Open`).
 */
export function useResourceRailActions(
  {
    surface,
    commandOutcomes,
    currentSpace,
    deleteConfirmation,
    resourceDeletion,
    pluginGate,
  }: ComposedApp,
  {
    space,
    map: selectedMap,
    entityActions,
    availability,
    editingResourceBody,
    createFromResource,
    spaces,
    nodeIdOf = ownId,
  }: ResourceRailInput,
): ResourceRailActions {
  const { addResource, authorOnCanvas, deleteResource, leaveMap } = availability;
  const edits = useSyncExternalStore(pluginGate.subscribe, pluginGate.sourceEdits);
  const removeFromMap = useMemo(
    () =>
      removeFromMapAsking({
        surface,
        commandOutcomes,
        deleteConfirmation,
        nodeIdOf,
        gate: pluginGate,
      }),
    [surface, commandOutcomes, deleteConfirmation, nodeIdOf, pluginGate],
  );
  return useCallback(
    (
      resourceId: ResourceId,
      connect: EntityActionGroup,
      canvas: CanvasRailCommands = NO_CANVAS_COMMANDS,
    ): readonly EntityActionGroup[] => {
      const resource = space.lookup.resource(resourceId);
      // A node the projection is still drawing for a Resource the working Space
      // no longer has: no commands rather than commands that name nothing.
      if (resource === undefined) return [];
      // Entering is the application's: a Resource showing another Space's Map
      // enters the view it shows (ADR 0068), whichever plugin draws it.
      const shown = spaceSelection(resource);
      return resourceRailGroups(
        resource,
        entityActions({ kind: 'resource', resource, map: selectedMap }),
        connect,
        {
          removeReason:
            edits.size === 0
              ? undefined
              : protectionReason(
                  pluginGate.protectedBy(
                    [
                      resourceId,
                      ...selectedAlongside(
                        resourceId,
                        surface.adapter.getState().projection?.nodes ?? [],
                      ),
                    ],
                    selectedMap.id,
                  ),
                ),
          deleteReason: protectionReason(pluginGate.protectedBy([resourceId])),
          createFrom:
            railOfferings(resource, addResource, RESOURCE_CREATIONS)?.map(({ kind, label }) => ({
              kind,
              label,
              run: () => createFromResource(kind, resource),
            })) ?? null,
          removeFromMap: bindCommand(REMOVE_SELECTION, {
            occurrence: {
              authorOnCanvas,
              bodyEditing: editingResourceBody,
              removeFromMap: (resourceIds) =>
                removeFromMap(
                  resourceIds,
                  railRemovalFocusFallback(surface, resourceId, nodeIdOf(resourceId)),
                ),
              deleteSelectedEdge: () => undefined,
            },
            subject: {
              kind: 'resource',
              resourceId,
              alongside: () =>
                selectedAlongside(resourceId, surface.adapter.getState().projection?.nodes ?? []),
            },
          }),
          deleteFromSpace: deleteResource
            ? () =>
                resourceDeletion.askToDelete(
                  resource,
                  railFocusFallback(currentSpace, resourceId, nodeIdOf(resourceId)),
                )
            : null,
          enter:
            spaces === null || shown === undefined
              ? null
              : {
                  available: leaveMap,
                  run: () => {
                    void commandOutcomes.run(
                      'space-enter',
                      async () =>
                        spaces.enter(
                          shown.spaceId,
                          shown.map,
                          shown.graph,
                          shown.framing,
                          space.id,
                        ),
                      { subject: titleName(resource.title) },
                    );
                  },
                },
          ...canvas,
        },
      );
    },
    [
      space,
      selectedMap,
      entityActions,
      addResource,
      authorOnCanvas,
      deleteResource,
      leaveMap,
      editingResourceBody,
      createFromResource,
      spaces,
      surface,
      removeFromMap,
      nodeIdOf,
      commandOutcomes,
      currentSpace,
      resourceDeletion,
      edits,
      pluginGate,
    ],
  );
}
