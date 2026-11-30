# Component ratchet inventory

This inventory records syntax the gate still sees in package TSX files after the extractions. A file without a row has no remaining counted sites. A counted branch can still be a render or effect applying an outcome. The [audit](spec.md#component-decisions) names the product decisions reviewed for this work.

The line numbers below point to remaining calculations and render-time writes. They refer to commit `cc61d0a0`. The gate reports current lines when a count changes.

| File | Calculations | Branches | Render writes | Calculation or write lines |
| --- | ---: | ---: | ---: | --- |
| `packages/app/src/App.tsx` | 0 | 6 | 0 | — |
| `packages/app/src/components/Application.tsx` | 0 | 2 | 0 | — |
| `packages/app/src/components/AuthorableEdge.tsx` | 0 | 15 | 0 | — |
| `packages/app/src/components/CanvasContinuation.tsx` | 0 | 13 | 0 | — |
| `packages/app/src/components/CanvasMapEmbed.tsx` | 6 | 3 | 0 | 29, 30, 31 |
| `packages/app/src/components/ChromeContinuation.tsx` | 0 | 11 | 0 | — |
| `packages/app/src/components/CommandDock.tsx` | 0 | 19 | 0 | — |
| `packages/app/src/components/CommandDockMapGraph.tsx` | 0 | 4 | 0 | — |
| `packages/app/src/components/CommandDockParts.tsx` | 0 | 5 | 0 | — |
| `packages/app/src/components/CommandDockResources.tsx` | 0 | 6 | 0 | — |
| `packages/app/src/components/CommandDockSpaces.tsx` | 0 | 9 | 0 | — |
| `packages/app/src/components/DeleteConfirmation.tsx` | 0 | 4 | 0 | — |
| `packages/app/src/components/EmbeddedMapAuthoring.tsx` | 2 | 15 | 2 | 159, 187, 199, 200 |
| `packages/app/src/components/FullView.tsx` | 0 | 1 | 0 | — |
| `packages/app/src/components/GitHubLocationForm.tsx` | 0 | 2 | 0 | — |
| `packages/app/src/components/NewResourcePreview.tsx` | 0 | 4 | 0 | — |
| `packages/app/src/components/NotesWindow.tsx` | 0 | 4 | 0 | — |
| `packages/app/src/components/NotesWindowApplication.tsx` | 5 | 4 | 0 | 43, 44, 64 |
| `packages/app/src/components/OpenSpacesApplication.tsx` | 0 | 1 | 0 | — |
| `packages/app/src/components/PersistenceControl.tsx` | 0 | 12 | 2 | 110, 290 |
| `packages/app/src/components/PresentedMapEmbed.tsx` | 0 | 1 | 0 | — |
| `packages/app/src/components/PresentedNotesList.tsx` | 0 | 2 | 0 | — |
| `packages/app/src/components/PresentedSpaceMap.tsx` | 0 | 10 | 0 | — |
| `packages/app/src/components/PresentingChrome.tsx` | 0 | 6 | 0 | — |
| `packages/app/src/components/PresentingStage.tsx` | 0 | 2 | 0 | — |
| `packages/app/src/components/ResourceConnect.tsx` | 0 | 6 | 0 | — |
| `packages/app/src/components/ResourcesPopover.tsx` | 2 | 47 | 4 | 385, 646, 648, 649, 653 |
| `packages/app/src/components/ShellNotice.tsx` | 0 | 3 | 0 | — |
| `packages/app/src/components/ShortcutSheet.tsx` | 0 | 2 | 0 | — |
| `packages/app/src/components/SpaceCanvas.tsx` | 0 | 135 | 5 | 429, 430, 566, 1390, 1391 |
| `packages/app/src/components/StagedResource.tsx` | 0 | 1 | 0 | — |
| `packages/app/src/components/StartPage.tsx` | 0 | 21 | 0 | — |
| `packages/app/src/components/StartWindow.tsx` | 0 | 24 | 0 | — |
| `packages/app/src/components/cameras.tsx` | 0 | 1 | 0 | — |
| `packages/app/src/edge-authoring-react.tsx` | 0 | 23 | 0 | — |
| `packages/app/src/resource-rail-actions.tsx` | 0 | 3 | 0 | — |
| `packages/plugin-image/src/view.tsx` | 2 | 30 | 0 | 98, 340 |
| `packages/plugin-markdown/src/view.tsx` | 0 | 1 | 0 | — |
| `packages/plugin-reference/src/view.tsx` | 0 | 3 | 0 | — |
| `packages/plugin-space/src/view.tsx` | 3 | 13 | 1 | 59, 218, 230 |
| `packages/plugin-ur/src/view.tsx` | 0 | 7 | 0 | — |
| `packages/react-flow-adapter/src/GraphHeadMarkers.tsx` | 0 | 1 | 0 | — |
| `packages/react-flow-adapter/src/GraphHud.tsx` | 4 | 7 | 0 | 126 |
| `packages/react-flow-adapter/src/ResourceNode.tsx` | 3 | 21 | 0 | 387 |
| `packages/react-flow-adapter/src/RoutedEdge.tsx` | 0 | 2 | 0 | — |
| `packages/react-flow-adapter/src/ZoomSlider.tsx` | 3 | 0 | 0 | 68, 73 |
| `packages/react-flow-adapter/src/connection-target-proximity.tsx` | 0 | 4 | 0 | — |
| `packages/resource-api/src/view/source-edited.tsx` | 0 | 48 | 1 | 506 |
| `packages/ui/src/CanvasCommandToolbar.tsx` | 0 | 1 | 0 | — |
| `packages/ui/src/ChoiceMenu.tsx` | 0 | 2 | 0 | — |
| `packages/ui/src/EdgeTitle.tsx` | 0 | 4 | 0 | — |
| `packages/ui/src/EdgeToolbar.tsx` | 0 | 1 | 0 | — |
| `packages/ui/src/EntityActionsMenu.tsx` | 1 | 5 | 1 | 320, 483 |
| `packages/ui/src/GraphHeadShape.tsx` | 0 | 3 | 0 | — |
| `packages/ui/src/InlineTitleEditor.tsx` | 0 | 12 | 0 | — |
| `packages/ui/src/MapTitle.tsx` | 0 | 3 | 0 | — |
| `packages/ui/src/MarkdownSourceEditor.tsx` | 4 | 4 | 0 | 238, 250 |
| `packages/ui/src/PaletteColorPicker.tsx` | 0 | 4 | 0 | — |
| `packages/ui/src/PersistenceIndicator.tsx` | 0 | 3 | 0 | — |
| `packages/ui/src/PluginResource.tsx` | 3 | 8 | 0 | 319, 336, 469 |
| `packages/ui/src/RailChoiceMenu.tsx` | 0 | 2 | 0 | — |
| `packages/ui/src/ResourceEmbedding.tsx` | 0 | 10 | 0 | — |
| `packages/ui/src/ResourceKindIcon.tsx` | 0 | 7 | 0 | — |
| `packages/ui/src/ResourceRailActions.tsx` | 0 | 2 | 0 | — |
| `packages/ui/src/ResourceSearchCombobox.tsx` | 0 | 3 | 0 | — |
| `packages/ui/src/ResourceTextHost.tsx` | 0 | 8 | 0 | — |
| `packages/ui/src/SpaceResourceSelectors.tsx` | 0 | 18 | 0 | — |
| `packages/ui/src/Stage.tsx` | 0 | 1 | 0 | — |
| `packages/ui/src/SwatchMenu.tsx` | 0 | 1 | 0 | — |
| `packages/ui/src/components/field.tsx` | 0 | 4 | 0 | — |
| `packages/ui/src/components/input-group.tsx` | 0 | 2 | 0 | — |
| `packages/ui/src/components/kbd.tsx` | 0 | 1 | 0 | — |
| `packages/ui/src/components/separator.tsx` | 0 | 1 | 0 | — |
| `packages/ui/src/components/slider.tsx` | 0 | 4 | 0 | — |
| `packages/ui/src/plugin-catalog.tsx` | 0 | 4 | 0 | — |
