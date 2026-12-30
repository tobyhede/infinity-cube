/**
 * `applicationEvidence` is normally undeclared: the catalogue check requires
 * exactly one `packages/app/e2e` test tagged with the claim's id, found the
 * same way the Ladle evidence is. Declaring it here instead is a documented
 * exemption from that one requirement — the reason stands in place of the
 * test the check would otherwise demand, and Ladle evidence is still
 * required regardless.
 */
export interface ParityClaim {
  readonly id: string;
  readonly storyFile: string;
  readonly storyExport: string;
  readonly claim: string;
  readonly applicationEvidence?: string;
}

export const parityClaims: readonly ParityClaim[] = [
  {
    id: 'resource-border-settings',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'Border',
    claim:
      'Border applies visibility, width, style and opacity immediately and Escape dismisses the menu, keeping the choice and the selection ring.',
  },
  {
    id: 'resource-toolbar-survives-open-and-close',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'OpenAndClose',
    claim:
      'Open and Close keep the Resource selected and its toolbar drawn, by pointer or keyboard, and keyboard activation keeps focus on the command across both transitions.',
  },
  {
    id: 'resource-toolbar-draws-on-selection-with-open-last',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'OpenAndClose',
    claim:
      'A Resource at rest draws no toolbar; selected, its commands are drawn with Open last, while its kind glyph stays on the Resource at its top-right corner.',
  },
  {
    id: 'resource-open-and-close-draw-their-own-glyphs',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'OpenAndClose',
    claim:
      "Open and Close each draw a glyph of their own on the Resource's rail, unlike each other's and unlike every other command the rail draws beside them.",
  },
  {
    id: 'canvas-resource-actions-menu',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'RailActions',
    claim:
      "A Resource's actions menu opens from its rail control and from a right click on the Resource itself, offering the same commands both ways.",
  },
  {
    id: 'command-dock-creates-each-kind-in-one-press',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'Create offers the Markdown, Space, Image and Ur Resource kinds as peer controls rather than behind a disclosure, each named for the kind it makes, so one activation reaches any kind available in the Dock — and every kind completes its Edit on that one activation, an Image Resource once the file picker it opens has chosen a file (ADR 0089, ADR 0106). Reference Resource is not a Dock Create peer.',
  },
  {
    id: 'command-dock-packs-resources-onto-one-row',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'DockedLeft',
    claim:
      'On a side edge the Resources cluster packs onto one row at its neighbours’ height, its trigger giving up the slack track the three authored names need, with the disclosure and the four Create controls on one glyph pitch.',
  },
  {
    id: 'command-dock-identity-presentation',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'Space, Map and Graph names share typography and each disclose that identity’s list; Rename in the list continues in the existing editor, and Escape hands the caret back to the name.',
  },
  {
    id: 'resources-popover-adds-existing-map-members',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'AvailableResources',
    claim:
      'The Resources list, anchored to its own trigger, draws each Resource absent from the Map as a titled row carrying its kind glyph and a drag grip, and activates an existing Resource through the application Add to Map path.',
  },
  {
    id: 'resources-popover-opens-and-dismisses-without-locking-the-canvas',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'AvailableResources',
    claim:
      'The Resources list opens anchored to its own trigger, dismisses on Escape with focus returning to that trigger, and leaves the surface behind it both live and undismissing — which is what dropping a Resource onto the canvas is.',
  },
  {
    id: 'resources-popover-keeps-the-reader-in-the-list-after-a-keyboard-add',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'AvailableResources',
    claim:
      'A keyboard Add leaves the Resources list open and puts the caret back in its filter, rather than following the placed Resource onto the canvas — so adding several Resources costs one disclosure.',
  },
  {
    id: 'resources-popover-offers-the-meta-spaces-beside-the-resources',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'MetaSpaces',
    claim:
      'The Resources list offers the Meta Space’s Spaces interleaved with this Space’s Resources, each row carrying the glyph that says which it is, and the Spaces toggle takes them away without touching the Resources.',
  },
  {
    id: 'resources-popover-offers-delete-from-space-on-a-resource-row',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'MetaSpaces',
    claim:
      'Each Resource row ends in a Delete <name> from Space control on the row’s own line, drawn only while the row is hovered or holds keyboard focus and without moving the row; a Space row has none, and pressing the control asks to delete that Resource rather than adding it to the Map.',
  },
  {
    id: 'resources-popover-cuts-a-long-name-short',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'LongNames',
    claim:
      'A Resource or Space name longer than its row is cut short before the marks at the row’s end — its membership capsules and Delete — rather than running under them or past the row.',
  },
  {
    id: 'resources-popover-delete-takes-the-place-of-the-capsules',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'PlacedElsewhere',
    claim:
      'While a Resource row’s Delete is drawn, the membership capsules it is laid over are hidden; during a drag from the list, and on a row a pointer left holding focus, Delete is not drawn and the capsules show.',
  },
  {
    id: 'resources-popover-drags-a-space-onto-the-canvas',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'MetaSpaces',
    claim:
      'A Space row carries the drag grip and a tooltip naming both gestures, and dropping it on the canvas places that Space — authoring the Space Resource that frames it at the drop point — while the list that started the drag stays open to take its answer.',
  },
  {
    id: 'resources-popover-names-each-space-selection',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'SpaceSelections',
    claim:
      'Where a Space Resource row and a Space row share a name, each Space Resource row names the Map and Graph it selects, under its name and in its description, and the Space row reads "New Space Resource" and is named as adding a new Space Resource for that Space.',
  },
  {
    id: 'resources-popover-counts-what-each-filter-contributes',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'AvailableResources',
    claim:
      'Each filter switch draws its glyph with the number of rows it is contributing under the current search on its corner — including zero, and including a switch the reader has turned off — and the count moves with the search rather than reporting what the Space holds.',
  },
  {
    id: 'resources-popover-marks-where-else-a-resource-is-placed',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'PlacedElsewhere',
    claim:
      'A Resource the Map leaves out carries one capsule per other Map that places it, holding a dot for each of that Map’s Graphs with an Edge at it; hovering or focusing the row names each Map and its Graphs, and the row’s accessible description says the same.',
  },
  {
    id: 'resources-popover-distinguishes-an-empty-map',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'Empty',
    claim: 'A Map containing every Space Resource names that empty Resources View explicitly.',
  },
  {
    id: 'resources-popover-scrolls-a-long-list-on-a-narrow-screen',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'LongList',
    claim:
      'A long Resources list remains searchable and independently scrollable inside the viewport on a narrow screen.',
  },
  {
    id: 'resources-popover-withdraws-while-authoring-is-unavailable',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'Disabled',
    claim:
      'The Resources trigger is disabled while the Map cannot accept membership edits — presenting, an open Resource, or Reference Resource creation.',
  },
  {
    id: 'resources-popover-keeps-an-add-refusal-on-its-surface',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'Refused',
    claim: 'A refused Add remains visible in the open Resources list that asked for it.',
    applicationEvidence:
      'No browser gesture reaches a repeated Add. Completing the first one removes the Resource from `resourcesOutsideSelectedMap`, so the row unmounts before a second click can land on it, and only two events dispatched inside one task reach the refusal at all. The story is driven to the state instead, through the production Authoring composition, so the sentence it draws is the one `describeAuthoringRefusal` gives the application.',
  },
  {
    id: 'resources-popover-coexists-with-persistence-failure',
    storyFile: 'surfaces/resources-popover.stories.tsx',
    storyExport: 'PersistenceFailure',
    claim:
      'A failed membership save leaves the Resources list available beside the standing retryable persistence notice.',
  },
  {
    id: 'canvas-resource-fills-authored-node-rect',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ResizeControl',
    claim:
      'The production PluginResource fills a React Flow node whose authored rect differs from the collapsed default.',
  },
  {
    id: 'selected-resource-offers-one-resize-control',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ResizeControl',
    claim:
      'A selected Resource, Open or Closed, exposes one bottom-right resize control, and an unselected Resource exposes none.',
  },
  {
    id: 'selected-shape-frames-its-rect-for-resize',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ResizeControl',
    claim:
      'A selected Resource in a Shape other than the rectangle draws a thin frame at its rect, and its resize control sits on that frame’s bottom-right corner.',
  },
  {
    id: 'active-resource-resize-tracks-pointer-without-dimension-animation',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ResizeControl',
    claim:
      'An active Resource resize applies each proposed width and height directly, without animating either dimension behind the pointer.',
  },
  {
    id: 'markdown-resource-opens-and-closes-in-place',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'OpenAndClose',
    claim:
      'A Markdown Resource opens and closes inside its production React Flow node with authoring handles present, retaining one Resource and Title treatment; its content fades out inertly before unmounting while its Title stays bottom-anchored for the whole closing motion.',
  },
  {
    id: 'open-markdown-resource-owns-its-editing-lifecycle',
    storyFile: 'components/resource-editing.stories.tsx',
    storyExport: 'Markdown',
    claim:
      'An open Markdown Resource begins editing from its rendered body or rail without a second visible affordance, draws its source in the Editor Pane, keeps blur and Escape inert, and ends through Save, Mod-Enter or a pointer press on its tab’s close control, which asks before discarding a changed draft, while Close stays available.',
  },
  {
    id: 'running-edit-returns-to-its-editor-from-the-rail',
    storyFile: 'components/resource-editing.stories.tsx',
    storyExport: 'Markdown',
    claim:
      'While a Markdown Resource’s source edit is open, its rail keeps Edit beside Close, which keeps the draft, and Edit returns focus to the open editor without opening a second tab.',
  },
  {
    id: 'editor-pane-keeps-several-source-edits',
    storyFile: 'components/resource-editing.stories.tsx',
    storyExport: 'SeveralEdits',
    claim:
      'Edit on another Markdown Resource while an edit is open opens a second tab in the Editor Pane, selected, with the caret in its editor; the first edit is parked with its draft and caret, and selecting its tab gives it the Claim again.',
  },
  {
    id: 'editor-pane-splits-without-trapping-or-dismissing',
    storyFile: 'components/editor-pane.stories.tsx',
    storyExport: 'Desktop',
    claim:
      'The Editor Pane shares space with the Map, opens with the caret in the editor, allows Tab to leave, and stays open on Escape and outside presses.',
  },
  {
    id: 'editor-pane-moves-resizes-and-remembers',
    storyFile: 'components/editor-pane.stories.tsx',
    storyExport: 'Desktop',
    claim:
      'The Editor Pane moves to the left edge from its heading and resizes by its inner edge, and opens on that side at that width after a reload.',
  },
  {
    id: 'editor-pane-stacks-when-narrow',
    storyFile: 'components/editor-pane.stories.tsx',
    storyExport: 'Phone',
    claim:
      'The Editor Pane stacks below a narrow Map, with a resizable divider and no side control.',
  },
  {
    id: 'canvas-resource-exposes-kind-and-keyboard-actions',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'Actions',
    claim:
      'The production canvas Resource exposes Reference Resource identity and keyboard-focusable actions.',
  },
  {
    id: 'canvas-resource-shows-rest-selected-and-dragging-states',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'States',
    claim:
      'Rest, selected and dragging are visually distinct states for both a Markdown and a Reference Resource.',
    // React Flow's own selection/dragging booleans, and ResourceNode's translation
    // of them into PluginResource's four-value `state`, are unit-tested directly
    // (`ResourceNode.test.tsx`, "translates React Flow selection and dragging into
    // shared visual states"). Dragging a real Resource is exercised throughout
    // `editing.spec.ts`'s drag-and-drop coverage, and selection through
    // `canvas-resource-exposes-kind-and-keyboard-actions`'s own application
    // evidence above. What this story adds beyond those is the *visual*
    // pairing of state with treatment (box-shadow ring, rotated drop shadow)
    // side by side for review — and it renders through `CanvasResourceSpecimen`,
    // a thin pass-through to the shipped `PluginResource`, so there is no
    // facsimile that could drift from what the translated state actually
    // draws.
    applicationEvidence:
      'React Flow selection/dragging and their translation into state are covered by ResourceNode.test.tsx and by editing.spec.ts drag coverage; selection is also exercised by canvas-resource-exposes-kind-and-keyboard-actions. This story renders the shipped PluginResource through CanvasResourceSpecimen (no facsimile) to pin the visual treatment per state for review, which is not itself a distinct browser-observable product behaviour beyond those.',
  },
  {
    id: 'closed-resource-draws-only-its-title-lines',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'Closed',
    claim:
      'Every Closed Resource draws its kind glyph — bar an Ur Resource, whose Shape says what it is — its border treatment and one element per Title Line at the role the domain gave it — and draws nothing beneath the Title but the Title Lines the author typed.',
  },
  {
    id: 'ur-resource-draws-its-shape',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ResourceShapes',
    claim:
      'An Ur Resource draws the Shape its Map gives it — rectangle, pill, ellipse or diamond — at the Closed Size and at any size it is resized to, its outline touching the midpoint of each side of its rect where Edges attach, with its Title inside the outline and no kind glyph, its Shape saying what it is; every Shape draws the Title ladder (ADR 0121).',
  },
  {
    id: 'ur-resource-treatments-follow-its-shape',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ResourceShapeTreatments',
    claim:
      'An Ur Resource drawn in a Shape other than the rectangle rings its outline while selected, at any size, rather than the bounding rect (ADR 0121).',
  },
  {
    id: 'ur-resource-shape-chosen-from-its-rail',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ResourceShapeChoice',
    claim:
      "An Ur Resource's rail draws its Shape as a control whose face is the Shape it is drawn in, named `Shape: <Shape>`; it opens the four Shapes as an uncaptioned radio list, each row the Shape's glyph and its name with the current one chosen, and choosing one redraws the Resource in it (ADR 0121).",
  },
  {
    id: 'image-resource-draws-its-picture-bare',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ImageResource',
    claim:
      'An Image Resource is its picture: drawn over its whole rect at any size, fitted whole and never cropped, named by its Title, with no drawn Title and no Open or Close; at rest the canvas strokes no border, and selected it strokes its border and ring (ADR 0106, ADR 0142).',
  },
  {
    id: 'image-resource-shows-failed-state',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'ImageResource',
    claim:
      'An Image Resource whose picture does not load draws the failed-image state in its rect, naming the URL (ADR 0106).',
  },
  {
    id: 'open-image-resource-shows-skeleton-while-loading',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'OpenImageReference',
    claim:
      "Wherever an Image Resource's picture is drawn — its own rect, a Reference Resource's content, the Stage — a picture that has not loaded yet draws a skeleton in its place, a status named Loading image, and the picture replaces it on load. The Ladle story draws it through a Reference Resource, the one story whose picture a test can hold back.",
  },
  {
    id: 'image-resource-replace-from-the-rail',
    storyFile: 'space/replace-image.stories.tsx',
    storyExport: 'Default',
    claim:
      "An Image Resource's rail offers Replace, whose picker opens in the press; the chosen picture is stored and named in one Edit that keeps the Resource's identity, Title, placement and Edges (ADR 0106, ADR 0142).",
  },
  {
    id: 'image-resource-replace-holds-navigation',
    storyFile: 'space/replace-image.stories.tsx',
    storyExport: 'Default',
    claim:
      'While a Replace runs, the Resource says Replacing image… over its picture and the Dock’s navigation is drawn unavailable by aria-disabled and stays focusable; its answer releases them (ADR 0126).',
  },
  {
    id: 'image-resource-replace-refuses',
    storyFile: 'space/replace-image.stories.tsx',
    storyExport: 'Default',
    claim:
      'A file that is not a picture, or an SVG, is refused before anything is stored: the refusal is said over the picture in the application’s words, and the picture stays as it was (ADR 0106).',
  },
  {
    id: 'canvas-resource-shows-kind-treatment',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'Kinds',
    claim:
      "A Reference Resource's dotted border and redraw glyph, and a long Markdown title's three-line clamp, are the kind's own presentation.",
  },
  {
    // The claim sweeps the palette because what has to hold at every colour is
    // that the rail stays neutral, the Command Dock's own surface, while the
    // colour stays on the handles and Edges.
    id: 'canvas-resource-toolbar-is-neutral-and-graph-colour-stays-on-connections',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'Colours',
    claim:
      "A selected Resource's commands are drawn on the same neutral command surface as the Command Dock at every Active Graph colour, while the Resource's authoring handles and its Edges keep that colour.",
  },
  {
    id: 'dragged-resource-returns-its-chrome-to-rest',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'Drag',
    claim:
      'A Resource being moved draws as dragging and reveals none of its chrome — no toolbar and no Edge handles — though the pointer is still on it and the drag has Selected it; on release its toolbar is drawn again and hovering it reveals its handles.',
  },
  {
    id: 'canvas-resource-hover-reveals-handles-and-selection-draws-commands',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'Hover',
    claim:
      "Hovering the real React Flow node reveals the adapter's Edge handles and none of PluginResource's commands; selecting it draws its commands in React Flow's NodeToolbar.",
  },
  {
    id: 'canvas-resource-owns-title-editing-and-refusal',
    storyFile: 'components/resource-editing.stories.tsx',
    storyExport: 'Title',
    claim:
      "The canvas Resource's displayed Title is a named pointer and keyboard control that opens its field with the value selected, keeps a refused draft field-local, completes on Enter and cancels on Escape.",
  },
  {
    id: 'two-space-resources-draw-one-target-at-their-own-selections',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'TwoSelectionsOfOneTarget',
    claim:
      'Two Space Resources referencing one Space each draw the Map they store rather than the target\u2019s own opening Map, so their embeddings differ in membership while converging on one Space.',
    // Both Space Resources can be authored in a browser, but only against a target
    // that owns two Maps \u2014 and a second Map is Add Map, which acts
    // on the Space the author is *in*, reached through the rail's Enter command.
    // The gap is a target that already owns
    // two Maps \u2014 the e2e fixture does not author
    // that second Map through the browser \u2014 so the claim takes the
    // documented exemption meanwhile.
    applicationEvidence:
      'A second Map in the target is Add Map from inside that Space. Entering a Space Resource is now the rail command `space-cards/11` owns, but this claim still needs a target that already owns two Maps — the e2e fixture does not author that second Map through the browser. `packages/app/test/space-resource-authoring.test.tsx` proves two Space Resources keeping their own selections through the application path meanwhile, and `test/support/repository-contract.ts` proves the pair survives the aggregate round trip.',
  },
  {
    id: 'space-resource-offers-enter',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'EnterSpace',
    claim:
      'A Space Resource offers Enter in its entity menu; activating it is the crossing that adds the target to Open Spaces and shows that Space.',
  },
  {
    id: 'space-resource-opens-independently',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'OpenIndependently',
    claim:
      'A Space Resource offers Copy Space link and Open in new tab for the Space it shows, at that Space’s own address and with no containing Map or presentation.',
  },
  {
    id: 'open-reference-shows-target-markdown-read-only',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'OpenReference',
    claim:
      'An Open Reference Resource keeps its own Title, renders its Target Markdown read-only, and offers Close without Target or source-edit controls.',
  },
  {
    id: 'open-reference-draws-target-image-read-only',
    storyFile: 'components/resource.stories.tsx',
    storyExport: 'OpenImageReference',
    claim:
      "An Open Reference Resource whose Target is an Image Resource draws the Target's picture read-only, named by its own Title and renamed from its rail without touching the Target's, offering Close and no Replace, and naming the URL with no Replace when the picture does not load (ADR 0070, ADR 0106, ADR 0142).",
  },
  /*
   * **No claim covers a saving lifecycle.** The Command Dock mounts
   * `PersistenceControl` only for a conflict and a rejection — there is no
   * resting cue, because a commit settles faster than a dot can be read — so
   * saving is unreachable in the application, and a stable story for a state
   * production cannot reach is not parity evidence (ADR 0052).
   *
   * `PersistenceIndicator` itself keeps a production path and needs no
   * inventory entry: an acknowledged rejection draws it, which is the Dock's
   * `SaveRejected` story, and the coverage walk reaches the module through
   * `PersistenceControl`.
   */
  /*
   * The Command Dock (ADR 0082). Each claim below states one obligation in the
   * Dock's own words.
   *
   * A Resource's Copy link to Resource in Map, Copy link to Resource and Delete
   * from Space belong to the Resource rail (ADR 0073) and not to this surface —
   * the Dock's organising rule is that a Resource's own commands are absent.
   * The menu is claimed as `canvas-resource-actions-menu`, against the rail's
   * stable `Components/Resource` story; the copied destinations keep their
   * browser evidence in `space-routing.spec.ts` untagged.
   */
  {
    id: 'command-dock-marks-one-current-map',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      "Exactly one authored Map is the one drawing the canvas, chosen from the Map cluster's single exclusive list, which names the chosen one on the cluster itself.",
  },
  {
    id: 'command-dock-chooses-theme',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Themed',
    claim:
      "The Dock's last cluster chooses the page's theme from one exclusive list of Light, Dark and System, System until chosen; the choice turns the page over at once and outlives a reload.",
  },
  {
    id: 'command-dock-adds-an-empty-map',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'New Map sits in the Map menu beside the list it adds to, and creates and selects an empty Map without implicitly placing Resources.',
  },
  {
    id: 'command-dock-adds-graph',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'New Graph sits in the Graph menu beside the list it adds to, and appends, colours and activates one empty Graph in one Edit.',
  },
  {
    id: 'command-dock-recolors-graph',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      "The Graph menu's Colour submenu offers the application's palette and stores the chosen colour on the active Graph.",
  },
  {
    id: 'command-dock-deletes-graph',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'Delete Graph asks first, then removes the active Graph when the Map owns more than one, and is present but unavailable on the last Graph the Map keeps.',
  },
  {
    id: 'command-dock-copies-graph-destinations',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'The Graph menu offers Copy link to Graph, building the current-Map address, and offers no permanent address of its own.',
  },
  {
    id: 'command-dock-recolors-graph-through-swatch-picker',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'Colour… in the Graph menu opens a palette-bound swatch grid offering every Tableau Classic 20 slot, each named in its accessible label; choosing one recolours the Active Graph.',
  },
  {
    id: 'command-dock-changes-graph-head-shape',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'Shape… sits directly under Colour… in the Graph menu, its trigger showing the Active Graph’s head shape; it opens the four head shapes as swatches in the Graph’s colour with the current one marked, and choosing one stores it on the Active Graph and closes the menu.',
  },
  {
    id: 'palette-color-picker-chooses-a-closed-palette-colour',
    storyFile: 'components/palette-color-picker.stories.tsx',
    storyExport: 'Default',
    claim:
      'A closed palette opens as a swatch grid in a popover; the chosen swatch is visibly selected and choosing one invokes the caller and closes the popover.',
    applicationEvidence:
      'The Command Dock draws Graph recolour as the Graph menu’s own swatch radio items (`SwatchMenuRadioGroup`) in a submenu; this story covers the popover wrapper. `command-dock-recolors-graph-through-swatch-picker` in editing.spec.ts exercises recolour through the real authoring stack.',
  },
  {
    id: 'command-dock-edits-identity-names',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'The Space, Map and Graph names each disclose that identity’s list; Rename in the list continues in the existing in-place editor as one refusable draft that keeps a refusal on the field, completes on Enter and cancels on Escape.',
  },
  {
    id: 'command-dock-marks-the-space-one-crossing-up',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'A Space entered from another names that one Space as its Opener, marked with OPEN, and holds every other open Space behind the Open Spaces disclosure beside it. The Spaces trigger draws OPEN, and the Space you are in draws a cube whichever Space it is, Meta included.',
  },
  {
    id: 'command-dock-keeps-its-names-on-a-side-edge',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'DockedLeft',
    claim:
      'Docked to a side edge the surface is a column of named rows rather than a rail of glyphs, and its disclosures open away from that edge into the canvas.',
  },
  {
    id: 'command-dock-always-reaches-meta',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'NewSpace',
    claim:
      'The Open Spaces menu is drawn in every Space and lists the Meta Space first by its own title, marked with OPEN, with a cube on every other open Space, and choosing it opens Meta even when Meta is not open.',
  },
  {
    id: 'command-dock-names-a-new-spaces-initial-map-and-graph',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'NewSpace',
    claim:
      'A new Space names its initial Map and its empty Active Graph rather than leaving either cluster blank, and cannot present.',
  },
  {
    id: 'command-dock-withdraws-entirely-while-presenting',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Presenting',
    claim:
      'Presenting hides the command toolbar and leaves the presenting chrome; a failed save remains reported with Retry reachable.',
  },
  {
    id: 'command-dock-draws-its-menu-buttons-unavailable',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Replacing',
    claim:
      'While an Image Resource’s Replace runs, Open Spaces and the Space, Map and Graph names each report aria-disabled, stay in the Dock’s arrow order and open nothing when pressed.',
  },
  {
    id: 'command-dock-offers-a-mounted-session-every-edit',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Mounted',
    claim:
      'A mounted session draws no mark in the Dock, and offers rename, Create, Present and the Space, Map and Graph choices as any session does.',
  },
  {
    id: 'mounted-edits-notice-reports-where-edits-are-kept',
    storyFile: 'components/operational-feedback.stories.tsx',
    storyExport: 'MountedEdits',
    claim:
      'A mounted session’s notice says its Edits are kept in this page only and nothing is written to GitHub, as a polite status rather than an alert, and its dismissal puts it away.',
  },
  {
    id: 'command-dock-fits-a-narrow-container',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Narrow',
    claim:
      'At phone width every cluster keeps its name, its disclosure and its place in the roving order, reached by scrolling the surface along its own axis with nothing to dismiss first.',
  },
  {
    id: 'command-dock-recovers-retryable-failure',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'SaveFailed',
    claim:
      'A retryable persistence failure keeps local work visible and offers Retry beside the toolbar rather than inside it.',
  },
  {
    id: 'command-dock-reports-permanent-rejection',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'SaveRejected',
    claim: 'Permanent persistence rejection explains the reason and can be acknowledged.',
  },
  {
    id: 'command-dock-reports-aggregate-refusal',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'SaveRefused',
    claim:
      'A refused aggregate — a distinct persistence state from permanent rejection — explains the reason as one sentence and can be acknowledged, with no retry offered.',
  },
  {
    id: 'command-dock-explains-an-oversized-save',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'SaveTooLarge',
    claim:
      'A save over the request size limit is explained beside Retry rather than in a dialog, counting every Space the request carries; the Edits stay, a Retry still over the limit is refused again, and a save that fits clears the notice.',
  },
  {
    id: 'command-dock-names-the-space-blocking-a-save',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'SaveBlocked',
    claim:
      'A save whose recovery another Space blocks names that Space and opens it, keeps the unsaved Edits, sends nothing when the blocker is resolved, and saves them on Retry.',
    applicationEvidence:
      'Reaching the state in a browser needs a coordinated Space Resource creation rejected and a second one inside its target answered with a conflict, which no browser-driven e2e can script against the memory host: its repository answers from what it stores rather than from a queue. `packages/app/test/blocked-save-retry.test.tsx` drives that sequence through `createOpenSpaces` and the rendered `OpenSpacesApplication`, from the notice through Open, Reload and Go to, to Retry.',
  },
  {
    id: 'command-dock-resolves-conflict',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'SaveConflict',
    claim: 'A revision conflict blocks dismissal until local or stored work is chosen.',
  },
  {
    id: 'command-dock-names-an-unwell-open-space',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'SaveFailedElsewhere',
    claim:
      'The bar marks that another open Space is unwell before anything is disclosed, and the Open Spaces menu names which one, in words rather than colour alone, offering no recovery there.',
  },
  {
    id: 'presenting-line-offers-one-move',
    storyFile: 'components/presenting-chrome.stories.tsx',
    storyExport: 'Line',
    claim: 'A line offers one move, named as the destination it goes to.',
  },
  {
    id: 'presenting-space-activates-one-control-once',
    storyFile: 'components/presenting-chrome.stories.tsx',
    storyExport: 'Line',
    claim:
      'Space on a focused move activates that control once instead of also advancing globally.',
  },
  {
    id: 'presenting-fork-selects-then-commits',
    storyFile: 'components/presenting-chrome.stories.tsx',
    storyExport: 'Fork',
    claim: 'Choosing a fork branch selects it, and going commits down the branch chosen.',
  },
  {
    id: 'presenting-sink-ends-the-graph-and-can-retreat',
    storyFile: 'components/presenting-chrome.stories.tsx',
    storyExport: 'Sink',
    claim: 'A sink announces the end of the Graph and Back recovers the Resource before it.',
  },
  {
    id: 'presenting-narrow-keeps-choices-and-controls',
    storyFile: 'components/presenting-chrome.stories.tsx',
    storyExport: 'Narrow',
    claim: 'A narrow chrome keeps the choices in their own row above Back, guidance and Overview.',
  },
  {
    id: 'notes-window-draws-notes-in-map-order-and-every-move',
    storyFile: 'components/notes-window.stories.tsx',
    storyExport: 'Fork',
    claim:
      'The Notes window names the Graph its notes come from and draws the presented Resource’s notes top to bottom as they sit on the Map, and a preview of every move from it with the selected one marked.',
  },
  {
    id: 'notes-window-drives-the-presentation',
    storyFile: 'components/notes-window.stories.tsx',
    storyExport: 'OneNote',
    claim:
      'A move pressed in the Notes window, or the Stage’s own arrow keys pressed there, moves the presentation it follows, and the Notes window then draws the notes of the Resource arrived at.',
  },
  {
    id: 'notes-window-marks-the-end-and-a-resource-without-notes',
    storyFile: 'components/notes-window.stories.tsx',
    storyExport: 'End',
    claim:
      'At a Resource with no notes and no moves, the Notes window says there are no notes for it and that the presentation ends here, and still offers Back.',
  },
  {
    id: 'notes-window-waits-while-nothing-presents',
    storyFile: 'components/notes-window.stories.tsx',
    storyExport: 'NotPresenting',
    claim:
      'While no window presents its Space, the Notes window says it is not presenting and draws no timer and no controls.',
  },
  {
    id: 'stage-shows-rehearsal-notes-under-the-chrome',
    storyFile: 'components/stage.stories.tsx',
    storyExport: 'RehearsalNotes',
    claim:
      'Rehearsal notes start hidden; N or the Rehearsal notes button shows the presented Resource’s notes under the presenting chrome, they follow the traversal, and pressing either again hides them.',
  },
  {
    id: 'stage-frames-the-largest-16-9-above-the-chrome',
    storyFile: 'components/stage.stories.tsx',
    storyExport: 'LongRead',
    claim:
      'The Stage draws one 16:9 frame, the largest that fits above the presenting chrome, letterboxed in the room left over.',
  },
  {
    id: 'stage-scrolls-overflow-and-arrows-still-traverse',
    storyFile: 'components/stage.stories.tsx',
    storyExport: 'LongRead',
    claim:
      'Content longer than the frame and broken by a horizontal rule scrolls inside it by wheel and Page Up or Page Down, the arrow keys still traverse while the scroll region has focus, and the next Resource starts at its top.',
  },
  {
    id: 'stage-clips-content-with-no-rule',
    storyFile: 'components/stage.stories.tsx',
    storyExport: 'Unbroken',
    claim:
      'Content longer than the frame with no horizontal rule is clipped to the frame and never scrolls, by wheel or Page Down.',
  },
  {
    id: 'stage-fits-an-oversized-picture',
    storyFile: 'components/stage.stories.tsx',
    storyExport: 'Picture',
    claim:
      'A picture larger than the frame is fitted inside it whole, neither clipped nor scrolled.',
  },
  {
    id: 'stage-centres-a-title-slide',
    storyFile: 'components/stage.stories.tsx',
    storyExport: 'TitleSlide',
    claim: 'An Ur Resource is drawn as its name alone, centred in the frame.',
  },
  {
    id: 'operational-feedback-startup-pending',
    storyFile: 'components/operational-feedback.stories.tsx',
    storyExport: 'Starting',
    claim:
      'Startup draws the product mark over one announced “Starting…”, from first paint until the opened Space replaces it.',
  },
  {
    id: 'operational-feedback-startup-failure',
    storyFile: 'components/operational-feedback.stories.tsx',
    storyExport: 'Startup',
    claim: 'A Space the backend cannot open fails startup with the real diagnostic detail.',
  },
  {
    id: 'operational-feedback-space-app-failure',
    storyFile: 'components/operational-feedback.stories.tsx',
    storyExport: 'SpaceApp',
    claim:
      "The Space app's error boundary reports a mounted app's render throw instead of leaving a blank page.",
    // Every production write path that could hand `App` a bad working
    // snapshot validates first and refuses inline rather than installing it:
    // Open Spaces (initial load), Space Authoring's edit completion,
    // and the conflict accept/reload flow (`acceptStoredSpace` in
    // space-authoring.ts, guarding exactly this). Reaching this boundary means
    // an invariant already broke — see `SpaceApp.tsx`'s own doc comment — and
    // the only place that is exercised is `packages/app/test/SpaceApp.test.tsx`,
    // which opens a session directly with a pre-corrupted snapshot: an
    // internal API no browser-driven `packages/app/e2e` test can reach. There
    // is no legitimate user- or network-observable flow left to drive it
    // through the real app, so this claim is Ladle-only.
    applicationEvidence:
      'Unreachable through any current legitimate browser-driven flow — every production path that could install a bad working snapshot validates first (Open Spaces, Space Authoring edit completion, conflict accept/reload). Covered instead by packages/app/test/SpaceApp.test.tsx, which reaches the boundary only via the internal openSpaceSession API.',
  },
  {
    id: 'operational-feedback-placement-failure',
    storyFile: 'components/operational-feedback.stories.tsx',
    storyExport: 'Placement',
    claim: 'A strategy that cannot produce positions fails placement with its own diagnostic.',
    applicationEvidence:
      'Selectable V1 Maps use the in-process positioned strategy, which cannot reject, so no application flow reaches a failed placement. The failed state becomes the failure diagnostic in packages/app/test/canvas-content.test.ts.',
  },
  {
    id: 'operational-feedback-placement-pending',
    storyFile: 'components/operational-feedback.stories.tsx',
    storyExport: 'Arranging',
    claim: 'The canvas shows a busy state while a strategy is still arranging Resources.',
    applicationEvidence:
      'The positioned strategy settles before Playwright can deterministically observe the pending frame. Covered by packages/app/test/placement-rendering.test.tsx.',
  },
  {
    id: 'edge-toolbar-offers-edit-title-and-delete',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      'Selecting an Active Graph Edge reveals one toolbar named for the Edge — its Title, or From → To — holding Rename, the Title eye and Delete as one `Edge commands` group; Delete asks first, then removes the Edge from its Graph.',
  },
  {
    id: 'edge-toolbar-keeps-screen-size',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      "An Active Graph Edge's toolbar and its commands hold their screen size at every zoom, as a Resource's toolbar does.",
  },
  {
    id: 'edge-toolbar-reveals-on-hover',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      "Hovering an Active Graph Edge's line reveals its toolbar, which stays while the pointer crosses onto it and goes a moment after the pointer leaves.",
  },
  {
    id: 'edge-title-is-written-in-place',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      "An Edge's Title is written in a field drawn where it stands, begun from Edit or by pressing the revealed Title; Enter completes and Escape cancels, each returning focus to the Title.",
  },
  {
    id: 'edge-title-hides-at-rest',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      "The eye hides an Edge's Title at rest and shows it again: a hidden Title draws nothing at rest and is drawn dimmed while its Edge is revealed, and the eye is disabled on an Edge with no Title and while a Title is being written, where pressing it leaves the caret in the field.",
  },
  {
    id: 'edge-title-fits-its-edge',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      'At rest a Title is fitted inside its Edge and ellipsed, with the whole Title in its tooltip, and draws nothing on an Edge too short to hold one; while its Edge is revealed it is drawn whole up to the ceiling, raised over the Resources. Only the Active Graph draws Titles.',
  },
  {
    id: 'edge-toolbar-keyboard',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      'Enter on a focused Active Graph Edge moves focus into its toolbar, the arrows rove within it and Escape returns to the Edge; Tab from the Edge goes to the next Edge.',
  },
  {
    id: 'edge-toolbar-reports-refusals',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Refused',
    claim:
      "A refused Edge command is reported in one alert region under the Edge's toolbar, and goes when the selection moves.",
    applicationEvidence:
      'Unreachable through any browser gesture — the eye is disabled without a Title, a single-line field cannot hold a line break, and a stale Edge needs the Space to change under a drawn toolbar. Covered instead by packages/app/test/edge-authoring-react.test.tsx (the region, its placement and its clearing) and packages/app/test/edge-authoring.test.ts (the retained refusal).',
  },
  {
    id: 'resource-connect-draws-an-edge-from-the-keyboard',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      "Connect to Resource in a Resource's Actions menu opens the Resources list over the Map's placed Resources bar this one, with its search and kind filters and no Spaces source; choosing one by keyboard draws an Edge in the Active Graph and lands focus on it, selected, so Enter reaches its toolbar.",
  },
  {
    id: 'resource-connect-keeps-refused-targets',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      'A Resource the Edge could not be drawn to stays in the Connect list, unavailable and reachable, with the reason the pointer gesture would meet; Escape closes the list back to the Resource’s Actions trigger.',
  },
  {
    id: 'resource-connect-creates-a-new-resource',
    storyFile: 'space/edge-toolbar.stories.tsx',
    storyExport: 'Default',
    claim:
      "The Connect list's last row creates a Markdown Resource beside this one and draws the Edge to it, landing focus on that Edge.",
  },
  {
    id: 'canvas-zoom-control-operates-the-real-viewport',
    storyFile: 'components/zoom-control.stories.tsx',
    storyExport: 'Canvas',
    claim:
      'The themed canvas control continuously zooms with its slider, zooms with its buttons and fits the real React Flow viewport.',
  },
  {
    id: 'delete-confirmation-asks-before-deleting-a-map',
    storyFile: 'components/delete-confirmation.stories.tsx',
    storyExport: 'Map',
    claim:
      'Delete Map asks `Delete “{Map}” from this Space?`, saying the Map, its Graphs and their Edges are deleted while its Resources stay, and Cancel closes the question with the caret back on the command that asked it.',
  },
  {
    id: 'delete-confirmation-asks-before-deleting-a-graph',
    storyFile: 'components/delete-confirmation.stories.tsx',
    storyExport: 'Graph',
    claim:
      'Delete Graph asks `Delete “{Graph}” from “{Map}”?`, saying the Graph and its Edges are deleted, and Cancel closes the question with the caret back on the command that asked it.',
  },
  {
    id: 'delete-confirmation-asks-before-deleting-an-edge',
    storyFile: 'components/delete-confirmation.stories.tsx',
    storyExport: 'Edge',
    claim:
      'Delete Edge asks `Delete Edge {name}?`, naming an untitled Edge by its two ends, and Cancel closes the question with the caret back on the command that asked it.',
  },
  {
    id: 'delete-confirmation-lists-what-a-resource-deletion-reaches',
    storyFile: 'components/delete-confirmation.stories.tsx',
    storyExport: 'Resource',
    claim:
      'Delete from Space asks `Delete “{Resource}” from this Space?` and names each Map that places the Resource with the Graphs it owns that hold an Edge connected to it beneath, and the question opens with the caret on Cancel.',
  },
  {
    id: 'delete-confirmation-warns-a-space-resource-reaches-its-space',
    storyFile: 'components/delete-confirmation.stories.tsx',
    storyExport: 'SpaceResource',
    claim:
      'Delete from Space on a Space Resource says that the last reference to a Space deletes that Space with it, along with every Space below it that nothing else references.',
  },
  {
    id: 'delete-confirmation-renews-removal',
    storyFile: 'components/delete-confirmation.stories.tsx',
    storyExport: 'RenewedRemoval',
    claim:
      'When an Edit adds an Edge outside the reach of a standing Remove from Map question, the updated question explains the change and focuses Remove from Map. Enter confirms, and Escape keeps the Resource and returns focus to the command.',
    applicationEvidence:
      'The modal blocks canvas edits while it is open. The story and app/test/map-removal.test.tsx use the production authoring controller to apply an Edge Edit between asking and answering.',
  },
  {
    id: 'open-space-resource-draws-its-selected-map',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      "An Open Space Resource draws the Map it selects — the target Space's own Resources and the one Graph across them — as sub-flow children of the containing canvas, whose measured boxes stay inside the Space Resource's own rect.",
  },
  {
    id: 'resource-toolbar-floats-above-its-corner',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      "A selected Resource's toolbar floats above its top-right corner, outside the Resource and clear of its top anchor, at the Command Dock's control size whatever the zoom, and stays operable above an Open Space Resource's embedded content.",
  },
  {
    id: 'space-resource-content-sized-footer',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      'The Space Resource title footer grows with title content and the embedded Map clips at its measured edge.',
  },
  {
    id: 'space-resource-canvas-padding',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim: 'Embedded Resources drag against equal top, left and right canvas padding.',
  },
  {
    id: 'space-resource-entity-menu',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      'Space Resource entity menus group Create Reference, Enter and independent opening, three concise copy links, and removal — Rename is absent, the Title editing on the drawn Resource instead; creating a Reference Resource shows the selected target Map read-only.',
  },
  {
    id: 'space-resource-context-menus-share-dock-actions',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      "Space Resource Map and Graph menus share the Dock's grouping grammar and commands and author the target — New, Colour, Shape, Rename, Copy link to Map or Copy link to Graph, and Delete, grouped and separated the same way — without navigating the containing Space. A refused Graph rename keeps the draft and reports in the notice area under the target Space's name; dismissing its notice keeps the editor open.",
  },
  {
    id: 'open-space-resource-chooses-its-context-on-the-shared-controls',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      "An Open Space Resource's Map and Graph choices extend its one rail toolbar with the Command Dock's shared clusters, controls and lists; arrows traverse them alongside entity actions and Close, and choosing one writes the Resource's stored context without moving the containing Space.",
  },
  {
    id: 'open-space-resource-drag-keeps-embedded-map-aligned',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      'Dragging an Open Space Resource translates its embedded Resources and Graph connectors as one aligned drawing throughout the gesture, without delayed catch-up after release.',
  },
  {
    id: 'embedded-map-resources-author-target',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      'Editing a Resource inside an Open Space Resource authors its target Space and updates both canvases; Edit offers the same connection handles as the host canvas, and those handles author the Graph the Space Resource is showing rather than a cross-Space Edge.',
  },
  {
    id: 'space-resource-portal-read-edit',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      'An Open Space Resource offers Edit and Done on its floating dock; Read keeps the embedding inert so dragging moves the containing Resource, and Edit makes the embedded canvas interactive without a second command surface.',
  },
  {
    id: 'space-resource-portal-framing',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'EnteredFromSpaceResource',
    claim:
      'A Space Resource stores camera framing independently of other Resources on the same target; Done, Close, reopen and Return restore it, Enter uses the browser-sized canvas rather than the source Resource rectangle, Map fallback clears framing and Graph fallback keeps it.',
  },
  {
    id: 'space-resource-portal-edit-is-the-host-canvas',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      'Portal Edit frames authored coordinates without stretching a Resource flow-pixel size; a Resource that leaves the window is clipped to it and never paints on the containing canvas after zoom-out.',
  },
  {
    id: 'embedded-source-edit-camera-reveal',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'TwoSelectionsOfOneTarget',
    claim:
      'Beginning a source edit inside an Open Space Resource pans the canvas to keep that drawing and its toolbar clear of the Editor Pane on either side, preserving the embedded Map’s framing.',
  },
  {
    id: 'space-resource-portal-independent-framing',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'TwoSelectionsOfOneTarget',
    claim:
      'Two Space Resources selecting the same target author framing independently of each other.',
    applicationEvidence:
      'Two Space Resources on one two-Map target is the Ladle fixture; the e2e fixture does not author that pair through the browser. packages/app/ladle-e2e/space-resource-embedded-map.spec.ts holds the independent-framing proof, and packages/app/e2e/space-resource.spec.ts covers persistence, reload, Enter/Return and Map/Graph fallback on one Space Resource.',
  },
  {
    id: 'graph-hud-and-dock-agree-on-the-active-graph',
    storyFile: 'surfaces/graph-hud.stories.tsx',
    storyExport: 'Retained',
    claim:
      'The canvas HUD keys every Graph the open Map owns and emphasises the active one, attached above a real MiniMap, and names neither the Space nor the Map the Command Dock already names.',
  },
  {
    id: 'graph-hud-key-hands-back-the-pointers-it-does-not-need',
    storyFile: 'surfaces/graph-hud.stories.tsx',
    storyExport: 'Retained',
    claim:
      'The canvas HUD’s key panel presses nothing, so a pointer over it reaches the canvas beneath rather than being swallowed by the Panel in the corner a Resource’s resize control lives in — while its toggle, the one control there, keeps the pointer.',
  },
  {
    id: 'graph-hud-starts-hidden-on-a-small-canvas',
    storyFile: 'surfaces/graph-hud.stories.tsx',
    storyExport: 'Retained',
    claim:
      'On a canvas the size of a phone the canvas HUD starts with its Graph key and minimap hidden behind its toggle, which shows and hides them both; on a roomy canvas it starts shown.',
  },
  {
    id: 'graph-hud-key-follows-the-open-map',
    storyFile: 'surfaces/graph-hud.stories.tsx',
    storyExport: 'SparseMap',
    claim:
      'The canvas HUD keys the Graphs of the Map it opens on, not the Graphs of the Space: a Map that owns one Graph draws a key of one, and the Graphs another Map owns are absent from it rather than dimmed.',
  },
  {
    id: 'graph-choice-rows-draw-the-graph-legend-mark',
    storyFile: 'space/command-dock.stories.tsx',
    storyExport: 'Default',
    claim:
      'Each row of the Graph list is marked with the mark the canvas HUD’s key draws — a line in that Graph’s colour ending in its head shape, the arrow where the Graph stores none — with no Graph glyph, while the Graph identity and Colour… keep the coloured Graph glyph and the Map list carries no mark.',
  },
  {
    id: 'open-space-resource-graph-rows-draw-the-graph-legend-mark',
    storyFile: 'surfaces/space-resource-embedded-map.stories.tsx',
    storyExport: 'SelectedMap',
    claim:
      'An Open Space Resource’s Graph list marks each row with the same legend mark, in the colour and head shape the target draws that Graph’s Edges in, and its Map list carries no mark.',
  },
  {
    id: 'github-location-form-refuses-a-location-that-does-not-read',
    storyFile: 'components/github-location-form.stories.tsx',
    storyExport: 'Asking',
    claim:
      'A mounted page asking for its GitHub location refuses one that does not read, beside the field with the parser’s reason and the field marked invalid, keeping what was typed; a location that reads clears the refusal and opens.',
  },
  {
    id: 'shortcut-sheet-lists-the-authoring-keys',
    storyFile: 'components/keyboard-shortcuts.stories.tsx',
    storyExport: 'Authoring',
    claim:
      '`?` while authoring opens the keyboard shortcuts sheet listing the canvas’s keys and Full View’s from the binding table, each with its keys, and Escape closes it.',
  },
  {
    id: 'shortcut-sheet-lists-the-presenting-keys',
    storyFile: 'components/keyboard-shortcuts.stories.tsx',
    storyExport: 'Presenting',
    claim:
      '`?` while presenting opens the keyboard shortcuts sheet listing the keys a presentation answers, and Escape closes the sheet alone.',
  },
  {
    id: 'start-window-makes-a-new-space-from-the-defaults',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'FirstLaunch',
    claim:
      'The desktop Start window with nothing recent offers New Space and Open Folder… beside Recent’s empty state; New Space replaces it with the form, Name focused on its default and Path read-only, naming the folder Create Space makes, and Create Space shows one status naming the Space until its window opens; Escape returns to the start screen.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-connects-to-a-postgresql-database',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'FirstLaunch',
    claim:
      'The desktop Start window offers Open SQLite File… and Connect PostgreSQL Database… beside Open Folder…; Connect PostgreSQL Database… shows a form with URL focused and a separate Password field that hides what is typed, Connect shows one status while the shell connects, a database the shell cannot open comes back as a notice above the buttons with the URL kept, and Escape returns to the start screen.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/open_folder/tests.rs` › `given_a_database_that_opens` and `given_a_database_that_does_not_open` hold the open behind Connect, and `src/scheme/tests/postgres.rs` the database it serves.',
  },
  {
    id: 'start-window-refuses-a-name-beside-the-field',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'FirstLaunch',
    claim:
      'New Space refuses a name with no letter or digit to name its folder beside Name, the field marked invalid and described by the reason, keeping the draft, and the folder line asks for a name instead of naming a folder; typing clears the refusal and names the folder, the name in lower case with its words joined by dashes.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-keeps-the-form-when-the-write-fails',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'FirstLaunch',
    claim:
      'A write that fails after Create Space because the disk is full is a notice above the buttons in one sentence, the system’s words behind a Details toggle that opens by keyboard, and the form comes back with the name and Path kept and Create Space in view, so the person can try again or cancel.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-shows-a-name-refusal-on-name',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'NameNoLettersOrDigits',
    claim:
      'A name with no letter or digit to name its folder shows on Name, the field marked invalid and described by the page’s sentence for the shell’s code, with no Details.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-shows-a-folder-with-files-on-name',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'NameFolderHoldsFiles',
    claim:
      'A folder by the chosen name’s folder name that already holds files shows on Name, naming the Path’s last folder and that folder and asking for another name, with no Details.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-shows-no-permission-on-location',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'LocationNoPermission',
    claim:
      'No permission to create folders in the Path shows on Path in place of the folder line, the field and Browse… described by it, the system’s words behind a closed Details, Create Space in view.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-shows-a-read-only-location-on-location',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'LocationReadOnly',
    claim:
      'A read-only Path shows on Path in place of the folder line, the field and Browse… described by it, the system’s words behind a closed Details, Create Space in view.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-shows-a-location-gone-on-location',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'LocationGone',
    claim:
      'A Path that cannot be found shows on Path in place of the folder line, the field and Browse… described by it, the system’s words behind a closed Details, Create Space in view.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-shows-a-full-disk-as-a-notice',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'DiskFull',
    claim:
      'A full disk is a notice above the buttons in one sentence, neither field marked invalid, the system’s words behind a closed Details, Create Space in view.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-offers-the-folder-of-a-space-not-opened',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'CreatedNotOpened',
    claim:
      'A Space written and not opened is a notice saying its folder is kept, offering Open Folder… beside a closed Details, Create Space in view.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
  {
    id: 'start-window-shows-anything-else-as-a-notice',
    storyFile: 'components/start-window.stories.tsx',
    storyExport: 'AnythingElse',
    claim:
      'Any other failure is a notice above the buttons asking the person to try again or choose another name or path, the system’s words behind a closed Details, Create Space in view.',
    applicationEvidence:
      'The Start window is a page of the desktop shell’s own build (ADR 0172), answered by its invoke commands, which no Playwright host serves; `packages/desktop/src-tauri/src/start/tests.rs` holds New Space over real folders, and ticket 02 of `.scratch/start-window` records it driven in a live WebKitGTK window.',
  },
] as const;
