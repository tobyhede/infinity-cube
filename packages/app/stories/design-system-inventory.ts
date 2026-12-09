/**
 * What the stable catalogue does not cover, and what the application still
 * styles by hand — the two gaps in the design system, written down.
 *
 * `pnpm ui:catalog:check` reads both literal lists and holds them to the tree:
 * an entry whose subject has since gained a story, lost its rule or stopped
 * existing fails, and a new production component or a new class block fails
 * until it is either built from `@project/ui` or recorded here with a reason.
 * That is the whole point — a gap costs a written justification, and a
 * justification that stops being true costs a red check.
 *
 * Neither list is a backlog. Some entries here are permanent and correct (a
 * composition root has no meaningful state to catalogue; React Flow's geometry
 * is not a design-system concern), and some name a real debt with a named
 * ticket. Both kinds say which they are, and an entry with neither a permanent
 * reason nor an owner is the one to be suspicious of.
 *
 * **A reason must be a property of its subject, never of this check.** One entry
 * currently breaks that rule and says so — `ResourceNode.tsx` is rendered by a stable
 * story the walk cannot follow — and it is a defect with a ticket rather than an
 * entry to keep.
 *
 * What this cannot decide: it proves a component is *rendered* by a stable
 * story, never that the story shows its meaningful states. That judgement stays
 * with human review, as the parity claim set's own semantic completeness does.
 */

/**
 * A production `.tsx` module no stable story renders.
 *
 * "Renders" is resolved through the import graph from every story under
 * `stories/components` and `stories/surfaces` — `stories/review` is excluded,
 * because a proposal is not production evidence (ADR 0052). A package barrel is
 * followed by the names taken through it rather than whole, so importing one
 * component from `@project/ui` does not silently catalogue the package.
 */
export const uncataloguedComponents = [
  {
    module: 'packages/ui/src/EditorDrawer.tsx',
    reason:
      'The Editor Drawer (ADR 0192) before the application mounts it: issue #714 builds it and settles its layout in `stories/review/editor-drawer.stories.tsx`, and no production surface draws it until the source edit moves into it. Its stable story and parity claims arrive with its promotion to the catalogue.',
  },
  {
    module: 'packages/ui/src/components/drawer.tsx',
    reason:
      'The shadcn Drawer that only `EditorDrawer` composes, so it is rendered wherever the Editor Drawer is: in the review story until the Editor Drawer is promoted to the catalogue.',
  },
  {
    module: 'packages/ui/src/components/resizable.tsx',
    reason:
      "The shadcn Resizable that only `EditorDrawer` composes, for the drawer's resize edge, so it is rendered wherever the Editor Drawer is: in the review story until the Editor Drawer is promoted to the catalogue.",
  },
  {
    module: 'packages/ui/src/components/tabs.tsx',
    reason:
      "The shadcn Tabs, here for the Editor Drawer's multi-tab design scene in `stories/review/editor-drawer.stories.tsx`. No production surface draws it: ADR 0192 gives the Editor Drawer one edit and no tabs, and ADR 0193, which would admit them, is proposed. It stays uncatalogued until ADR 0193 is accepted and built, or the scene and this component are removed.",
  },
  {
    module: 'packages/app/src/SpaceApp.tsx',
    reason:
      'Isolated single-Space mounting adapter, reached only by `packages/app/test/space-mounting.ts`. Startup mounts `OpenSpacesApplication` for every host, so no story renders this and an import edge would be the only evidence catalogue coverage could rest on.',
  },
  {
    module: 'packages/app/src/main.tsx',
    reason: 'The browser entry point: one `createRoot` call and startup composition.',
  },
  {
    module: 'packages/app/src/mount-main.tsx',
    reason:
      'The mount entry point (ADR 0130): one `createRoot` call and the mount composition, rendering `GitHubLocationForm` when the page has no location to mount.',
  },
  {
    module: 'packages/app/src/start-main.tsx',
    reason:
      "The desktop shell's Start window entry point (`start.html`): one `createRoot` call rendering `StartPage` over the shell's invoke commands, which only the desktop shell answers; `Components/Start Window` renders `StartPage` itself.",
  },
  {
    module: 'packages/resource-api/src/view/testing.tsx',
    reason:
      "The Resource API's test host (ADR 0142): `renderPlugin` draws a plugin's view in a plugin's own tests, and the lint zone keeps it out of every plugin's source, so no production surface or story renders it.",
  },
  {
    module: 'packages/react-flow-adapter/src/ResourceNode.tsx',
    reason:
      "A limit of the walk, not a property of the component — the one entry here that is a defect rather than a design fact, and `.scratch/architecture-review/issues/09` owns removing it. A stable story does render this: `canvas-resource-hover-reveals-handles-and-selection-draws-commands` mounts the real `ResourceNode` in a real `ReactFlow`. The checker cannot see it because the story reaches it through `nodeTypes`, which the adapter's index declares as a local `const` rather than re-exporting, so resolving the barrel by the names taken through it finds nothing.",
  },
  {
    module: 'packages/ui/src/Command.tsx',
    reason:
      'Deliberately without a consumer. It wraps cmdk, which ADR 0050 kept rather than migrating; `ResourceSearchCombobox` composes Base UI’s `Combobox` from `components/combobox.tsx` and does not reach this. Retiring a primitive an ADR names is a foundation decision, not a surface one.',
  },
  {
    module: 'packages/ui/src/ResourceSearchCombobox.tsx',
    reason:
      "Without a consumer since `.scratch/edge-toolbar/issues/05` removed reconnection: the selected Edge's endpoint editor was its only caller, and moving an Edge's end is now Delete and draw again. `issues/07` chose a Connect target on `ResourcesPopover` instead, and the note `CLAUDE.md` keeps about this component now says it has no consumer and that `ResourcesPopover` is how a Resource is chosen; whether to retire it is a foundation decision rather than a surface one.",
  },
  {
    module: 'packages/ui/src/components/combobox.tsx',
    reason:
      'The shadcn registry primitive `ResourceSearchCombobox` composes, and without a consumer for the same reason, since that component has none.',
  },
  {
    module: 'packages/ui/src/Select.tsx',
    reason:
      'Without a consumer since ADR 0089 retired the Space Resource creation pane, whose target-Space field was the last one. `CLAUDE.md` records that this primitive has spent a while with none before and came back; keeping it is also what closes the "one flow asking two ways" seam the UI requirements record (`docs/requirements/ui.md` UI-6), since choosing a Map or a Graph is `ChoiceMenu`\'s and choosing a Resource is the Resources list\'s everywhere that remains.',
  },
] as const;

/**
 * A class block `packages/app/src/styles.css` still declares.
 *
 * The block is the BEM root, so one entry covers its elements and modifiers.
 *
 * A block earns its place by being React Flow's geometry, React Flow's
 * integration, or a placement the framework forces into the application layer.
 * Product appearance does not: it belongs beside the component that draws it,
 * hand-rolled the way `canvas-resource.css` sits beside `PluginResource`.
 *
 * A rule naming no class at all — `#root`, the `*` and `body` resets — is keyed by
 * its leading attribute or id, or failing both by its leading element name, so those
 * cannot slip past by having no class to record.
 *
 * The Resource-choice popup's theme lives in
 * `packages/ui/src/resource-search-combobox.css` beside `ResourceSearchCombobox`, the
 * component it actually styles.
 */
export const handRolledStyles = [
  {
    block: 'react-flow',
    reason:
      "React Flow's own classes, restyled where the library's defaults do not suit the canvas. Integration styling by definition — no module here emits these names.",
  },
  {
    block: 'rf-resource-node',
    reason:
      "The adapter's node wrapper: resource sizing from `--resource-width`/`--resource-height` and the Open Resource's fill of the box the Map authored, per-Graph port and authoring-handle geometry, handle reveal driven by the connection state, and React Flow's own `NodeResizeControl` in the Resource's palette with the thin frame a selected Shape draws around its rect. React Flow measures against this box, so it cannot move into the component it wraps.",
  },
  {
    block: 'canvas-resource',
    reason:
      "Application state rather than appearance: the lean an embedded Resource is given while the Resource framing it is dragged — which is the application's, because only it knows which Resource frames which. `PluginResource`'s own appearance is in `packages/ui/src/canvas-resource.css`, beside the component.",
  },
  {
    block: 'graph-area',
    reason:
      'The flex item the `ReactFlow` instance fills; it owns React Flow integration geometry rather than product appearance.',
  },
  {
    block: 'root',
    reason:
      'The React mount point, sized with `html` and `body` so the app owns exactly one viewport and the page never scrolls. Not a component and not stylable from one.',
  },
  {
    block: '*',
    reason:
      'The `box-sizing: border-box` reset. A document-wide default no component can own, and every rule in this file and in `@project/ui` is written against it.',
  },
  {
    block: 'body',
    reason:
      'The base font stack and the page background and foreground colours, set once on the document. Not a component and not stylable from one — the `html, body, #root` sizing that gives the app its one viewport is recorded as `root` above.',
  },
  {
    block: 'new-resource-preview',
    reason:
      'Placement and opacity for the ghost Resource drawn over the canvas mid-drag. What it draws is a real `PluginResource`; this is only where it sits.',
  },
  {
    block: 'edge-control-layer',
    reason:
      "Placement, pointer-events and the raised stacking of an Active Graph Edge's Title and toolbar in React Flow's `EdgeLabelRenderer` portal, whose layer disables pointer events by default and is drawn beneath the Resources. `EdgeTitle` and `EdgeToolbar` own how the chrome looks.",
  },
  {
    block: 'canvas-refusal',
    reason:
      'Screen-fixed placement for the sentence a finished canvas command leaves behind — a completed pointer gesture, or a refused Backspace. The interaction is over, so there is no surface left on the canvas to attach it to.',
  },
  {
    block: 'shell',
    reason:
      'Viewport ownership: the app owns exactly one viewport and never scrolls the page, and the canvas notice is placed over the canvas without covering its controls. `AppShell` owns the chrome; this owns where it sits against a full-bleed canvas.',
  },
] as const;

/**
 * Interactive behaviour written by hand where no `@project/ui` component, shadcn
 * registry item or Base UI primitive supplies it (`$shadcn-first-ui`, ADR 0047).
 * Each entry is recorded before the behaviour is written, with the six answers
 * the skill asks for.
 */
export const interactiveDeviations = [
  {
    subject: 'Resource resize with Shift held at start',
    existingInfinityCubeComponentConsidered: 'ResourceNode with the existing NodeResizeControl',
    shadcnOrBaseUiConsidered: 'React Flow NodeResizeControl',
    productRequirement: 'Preserve the starting rect proportions for a complete Shift-drag',
    whyCompositionIsInsufficient: 'Changing keepAspectRatio during a drag tears down its listeners',
    customBehaviour:
      'Capture the starting ratio and constrain proposals through the stable callback',
    tests: 'aspect-ratio-resizing browser specification',
  },
  {
    subject: 'packages/plugin-image/src/view.tsx — dropping a file on the picture',
    existingInfinityCubeComponentConsidered:
      'The plugin draws inside its own rect with `@project/resource-api` alone (ADR 0142), so no `@project/ui` component is reachable from it; Replace itself is a rail command, which the host draws.',
    shadcnOrBaseUiConsidered:
      'The registry has no dropzone component and Base UI has no drop primitive.',
    productRequirement:
      "Issue 04 of `.scratch/resource-plugins/`: Replace also works by dropping a file on the picture, through the same Claim and exclusive work as the rail's Replace.",
    whyCompositionIsInsufficient:
      'Accepting a drop is HTML drag-and-drop event handling, which no composed component exposes; a variant cannot add it.',
    customBehaviour:
      "`dragover` is accepted and `drop` is taken on the plugin's root only where it offers Replace and only for a drag carrying files, both stopped so the canvas's own image drop does not also create a Resource; the drop cursor refuses a drop while a Replace runs; otherwise the dropped files go to the same Replace the rail starts, which refuses anything other than one picture in its own words before storing it.",
    tests:
      '`packages/plugin-image/test/image-plugin.test.tsx` (a dropped picture replaces it; the drop does not reach the canvas; more than one file is refused) and `packages/app/e2e/image-resource.spec.ts` (a picture dropped on an Image Resource replaces it, creating nothing).',
  },
  {
    subject: 'packages/plugin-image/src/view.tsx — renaming from the rail',
    existingInfinityCubeComponentConsidered:
      "The host's Title editor, which the host draws over a plugin that draws no Title while it is renamed from outside it (`drawsTitle: false`); the Resource API gives a plugin no way to open it from its own rail command, and no `@project/ui` component is reachable from a plugin (ADR 0142).",
    shadcnOrBaseUiConsidered:
      "shadcn's Textarea is a styled `<textarea>`, which the plugin cannot import; Base UI has no inline editor.",
    productRequirement:
      "Issue 04 of `.scratch/resource-plugins/`: Rename is on the Image plugin's rail, and the Title is the picture's text alternative, which no drawn Title shows.",
    whyCompositionIsInsufficient:
      'The plugin draws inside its own rect with `@project/resource-api` alone, so composition offers it no text field.',
    customBehaviour:
      "A `<textarea>` inside the plugin's Own region takes the caret; Enter or leaving it commits the Title, Shift-Enter breaks a line, Escape abandons it, and a composition in progress is left alone. A refused Title keeps the editor open with the draft and shows the refusal's words (ADR 0057); only a settled one closes it.",
    tests:
      '`packages/plugin-image/test/image-plugin.test.tsx` (renames from the rail; Escape abandons; a refused rename keeps its draft) and `packages/app/e2e/image-resource.spec.ts`.',
  },
  {
    subject: 'packages/plugin-mermaid/src/view.tsx — beginning an edit from a press on the diagram',
    existingInfinityCubeComponentConsidered:
      "The host's rendered Markdown, which begins an edit from a press on its own body, is drawn for Markdown text only; the Resource API offers no press target over markup a plugin inserts, and no `@project/ui` component is reachable from a plugin (ADR 0142).",
    shadcnOrBaseUiConsidered:
      "shadcn's Button and Base UI's Button are both outside what a plugin may import, and neither covers inserted SVG.",
    productRequirement:
      "UI-53 and ADR 0158: a selected Open Mermaid Resource begins an edit from a press on its body, as a Markdown Resource does, with the rail's Edit as the keyboard's way in.",
    whyCompositionIsInsufficient:
      'The plugin draws inside its own rect with `@project/resource-api` alone, and the diagram is SVG Mermaid answers, so composition offers it no press target.',
    customBehaviour:
      'A transparent `<button>` covers the drawn diagram only while `defineSourceEditedView` passes `edit`, which it does only while the Resource is selected and Edit is offered. It is named for the Edit it begins, out of the tab order, and stops its click so the canvas does not also act on it.',
    tests:
      '`packages/plugin-mermaid/test/mermaid-plugin.test.tsx` (begins an edit from a press on it where one is offered, out of the tab order) and `packages/resource-api/test/source-edited.test.tsx` (begins an edit from a press on its selected content; offers no press on content that is not selected).',
  },
  {
    subject: 'packages/resource-api/src/view/index.tsx — the Open and Close glyphs',
    existingInfinityCubeComponentConsidered:
      "`@project/ui`'s icon module (`packages/ui/src/icons.tsx`), which wraps Lucide; a plugin draws its rail with `@project/resource-api` alone (ADR 0142), and the Resource API depends on nothing but zod, so neither `@project/ui` nor `lucide-react` is reachable from the four plugins that offer Open and Close.",
    shadcnOrBaseUiConsidered:
      "Lucide, the registry's icon set (UI-3): `AlignJustify` is Open's artwork. No Lucide glyph says a Resource's summary rather than its detail, so Close has no Lucide glyph to import even where Lucide is reachable.",
    productRequirement:
      'ADR 0178: the Open and Close rail control gets its own glyph, so it no longer reads as Resize, and every plugin that offers Open and Close draws the same one.',
    whyCompositionIsInsufficient:
      'A plugin can import no icon component, so the shared glyph has to live in the Resource API, which can import no icon library; a glyph there is SVG written out.',
    customBehaviour:
      "`OpenIcon` is Lucide's `AlignJustify` path data drawn as an inline 14px SVG, hidden from assistive technology as every rail glyph is; `CloseIcon` is the same SVG without its middle line, a custom glyph by UI-3. Neither adds behaviour: the rail command around them is the host's.",
    tests:
      '`packages/resource-api/test/icons.test.tsx` (the lines each draws, its size and that it is hidden from assistive technology), `packages/app/ladle-e2e/resource-open.spec.ts` and `packages/app/e2e/resource-rail-hover.spec.ts` (`@parity:resource-open-and-close-draw-their-own-glyphs`).',
  },
  {
    subject: 'packages/resource-api/src/view/source-edited.tsx — the Edit, Save and Cancel glyphs',
    existingInfinityCubeComponentConsidered:
      "Lucide's `Pencil`, `Check` and `X`, which the Markdown and Mermaid plugins import for these rail commands today; `defineSourceEditedView` draws that rail for them inside the Resource API, which depends on nothing but zod, so neither `@project/ui`'s icon module nor `lucide-react` is reachable from it (ADR 0142).",
    shadcnOrBaseUiConsidered:
      "Lucide, the registry's icon set (UI-3), is the artwork: each glyph is Lucide's own path data, so nothing new is drawn.",
    productRequirement:
      'Issue 01 of `.scratch/source-edited-view/`: one module owns the rail of every plugin whose content is one text asset edited in the source editor, Edit, Save and Cancel included, with no change an author can see.',
    whyCompositionIsInsufficient:
      'The rail is drawn in the Resource API, which can import no icon library, so its glyphs are SVG written out, as `OpenIcon` and `CloseIcon` are.',
    customBehaviour:
      "Lucide's `Pencil`, `Check` and `X` path data drawn as inline 14px SVGs, hidden from assistive technology as every rail glyph is, `X` at the stroke width of 3 the plugins draw it at. None adds behaviour: the rail command around each is the host's.",
    tests:
      '`packages/resource-api/test/source-edited.test.tsx` (the rail it offers while editing and not).',
  },
  {
    subject: 'packages/app/src/browser-file-picker.ts — the browser file picker',
    existingInfinityCubeComponentConsidered:
      '`@project/ui`\'s `Input` with `type="file"`, which `ImageFilePicker` was. A component is mounted by a surface, so Create Image Resource and Replace image each mounted one and the app had two pickers.',
    shadcnOrBaseUiConsidered:
      'The registry and Base UI have no file picker; a file input is the browser’s own control, with nothing to compose.',
    productRequirement:
      'Issue 11 of `.scratch/resource-kind-modules/`: a kind’s Create runs where no component of its own is drawn, and Create Image Resource and a plugin’s picker (ADR 0142) open one picker.',
    whyCompositionIsInsufficient:
      'The press that opens it may be made where no component is drawn, so the input is attached for as long as the picker is open rather than rendered by React.',
    customBehaviour:
      'A file input kept out of the layout, the tab order and the accessibility tree, attached and clicked inside the press, removed when it answers; `cancel` answers nothing, and the next picker closes one that never settled, answering it nothing.',
    tests:
      '`packages/app/test/browser-file-picker.test.ts`, `packages/app/ladle-e2e/replace-image.spec.ts` and `packages/app/ladle-e2e/command-dock.spec.ts` (the browser’s file chooser opens from Replace and from Create Image Resource).',
  },
] as const;
