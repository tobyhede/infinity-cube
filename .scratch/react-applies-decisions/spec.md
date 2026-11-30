# React applies decisions

ADR 0184 separates product decisions from React wiring. This audit walks the TypeScript AST for functions named `use[A-Z]` in tracked package source. It found 53. Locations refer to the starting tree at `a2e6e48c`. React still reads input and applies outcomes. Browser reads, subscriptions and cleanup remain at the boundary.

For state transitions, return the previous object when nothing changes. Direct unit tests cover the transition and unchanged identity. Do not subscribe SpaceCanvas to per-frame React Flow transforms. The editor camera is tracked separately in PR #605.

## Hooks

| Hook and location | What it decides | What React applies | Proposed pure function |
| --- | --- | --- | --- |
| `useAddressedResource` · `packages/app/src/addressed-resource.ts:29` | URL with no Resource clears selection, otherwise selects and reveals | Subscribes to the location, writes selection and requests continuation | addressedResourceAction(Resource Id or null) → clear or select and reveal |
| `useCameraMoving` · `packages/app/src/camera-moving.ts:24` | A move has ended only if current and ended viewports match | Keeps the motion subscription and reports start and end | viewportStillMoving(current viewport, ended viewport) → boolean |
| `useCanvasRendering` · `packages/app/src/canvas-rendering.ts:65` | Chooses draft placement and whether a layout can project | Reads adapter, memoizes layout and projection, writes nodes and Edges | projectReadyCanvas(layout result, projection, Active Graph Id, Selected Resource Id) → projection or null |
| `useCanvasResourceAuthoring` · `packages/app/src/canvas-resource-authoring.ts:137` | Finds active Title editing, merges editor facts, invalidates caret and handles new Resource naming, parses Title completion, decorates nodes | Reads stores, dispatches Edits and reports editing/notice state | canvasTitleState(previous caret/created Id, Availability, creation request, Claims) → next state; canvasEditors(Claims, drawings, embedding, nodes) → editors; titleCompletion(input, working Resource) → completion or refusal |
| `useDockRenaming` · `packages/app/src/components/CommandDock.tsx:147` | Clears a rename on Replacement or changed identity and reads whether it is live | Stores rename, notifies the host in an effect | dockRenameState(previous state, Replacement epoch, current identities) → next state |
| `useIdentityCaret` · `packages/app/src/components/command-dock-shared.ts:55` | Only applies. The flag records a DOM caret movement and is consumed once for focus restoration | Reads and resets a ref, checks its provider | — |
| `useDockDisclosure` · `packages/app/src/components/command-dock-shared.ts:156` | Only applies. Maps the control's explicit open/close outcome to its registered identity | Binds the disclosure context and Id | — |
| `useDockChrome` · `packages/app/src/dock-chrome.ts:151` | Builds command availability and copy, maps edit and Exit outcomes to results and confirmation | Reads composition and stores, calls commands and installs confirmation or notices | dockCommandAvailability(facts, command offerings) → command flags; dockExitOutcome(result, Space identity) → confirmation or notice; dockRenameOutcome(completion) → report |
| `useEdgeAuthoring` · `packages/app/src/edge-authoring-react.tsx:211` | Decides eligible endpoints, pointer and Alt gesture outcomes, subject identity, and decorations | Reads events, drawings and authoring eligibility, dispatches Edge commands, handles timers and DOM focus | edgeGestureAction(resolved endpoints) and edgeDraftConnection(draft, target) → proposal or none; edgeReleasePointer(source, event) → pointer facts or none; edgeReleaseDrop(pointer, drawing facts) → shared drop candidate or none; edgePointerModifier(target, Alt) and edgeKeyModifier(connecting, key, event type) → modifier write or none; decorateEdgeFacts(Edges, subjects, titles, interactivity) → decorations; edgeControlState(enabled, draft, hovered) → control state |
| `useEmbeddedEditorCamera` · `packages/app/src/embedded-editor-camera.ts:22` | Computes embedded coordinates, cap and pan state | Reads Flow metrics and installs pan state | Out of scope. See PR #605 |
| `useKeepEditorInView` · `packages/app/src/keep-editor-in-view.ts:82` | Calls panToEditor and defers viewport writes while moving | Reads viewport and installs pan with setViewport | Out of scope. See PR #605 |
| `useKeyDispatcher` · `packages/app/src/key-dispatcher.ts:143` | Only applies. Retrieves the dispatcher or uses its unscoped adapter | Reads context | — |
| `useKeyAnswers` · `packages/app/src/key-dispatcher.ts:151` | Only applies. Registers key answers declared by its caller | Updates the latest answers and registers/unregisters in layout effects | — |
| `useKeyCover` · `packages/app/src/key-dispatcher.ts:168` | Only applies. The caller supplies whether its context covers other keys | Installs and releases dispatcher cover | — |
| `useUnsettledLeaveGuard` · `packages/app/src/leave-guard.ts:12` | Decides which persistence and replacement states need a browser leave guard | Registers or removes beforeunload | needsLeaveGuard(persistence, replacingImage) → boolean |
| `useMapEmbedding` · `packages/app/src/map-embedding/map-embedding-view.ts:24` | Only applies. Returns the current Map embedding context | Reads context | — |
| `useCanvasMapEmbedding` · `packages/app/src/map-embedding/map-embedding-view.ts:31` | Only applies. The embedding coordinator owns its decisions | Creates, updates and disposes the coordinator | — |
| `useDrawnMapEmbeddings` · `packages/app/src/map-embedding/map-embedding-view.ts:54` | Existing drawnEmbeddings computes requests. Reporting separately transforms nodes into Ids | Subscribes and reports the drawing to the coordinator | drawnEmbeddingReport(nodes, requests, ready) → report |
| `useNameOnCreation` · `packages/app/src/name-on-creation.ts:18` | Only applies. nameOnCreationOf owns the decision | Subscribes to continuation and calls the selector | — |
| `useOpenSpaces` · `packages/app/src/open-spaces-context.ts:8` | Only applies. Returns the Open Spaces context | Reads context | — |
| `useOpenSpacesStanding` · `packages/app/src/open-spaces-context.ts:55` | Only applies. showsSpace decides whether the Space is shown | Subscribes and calls the selector | — |
| `useAnySpaceReplacingImage` · `packages/app/src/open-spaces-context.ts:73` | Only applies. Reads the store's replacingImage field | Subscribes with an empty-store fallback | — |
| `useMountedEditsNotice` · `packages/app/src/open-spaces-context.ts:90` | Only applies. Reads notice state and its dismiss command | Subscribes and exposes dismissal | — |
| `usePlacementRendering` · `packages/app/src/placement-rendering.ts:36` | Chooses ready/failed outcome only when result still matches layout inputs | Runs strategy, stores settled answer, cancels stale work | placementResult(result, strategy graph, strategy) → ready, failed or pending |
| `usePluginGate` · `packages/app/src/plugin-host/plugin-gate-context.ts:10` | Only applies. Uses the composed gate when the provider supplies one | Reads gate context and App fallback | — |
| `useExclusiveRunning` · `packages/app/src/plugin-host/plugin-gate-context.ts:19` | Only applies. Reads whether the gate reports exclusive work | Subscribes to plugin gate | — |
| `usePresentingKeys` · `packages/app/src/presenting-keys.ts:21` | Transforms traversal command descriptors into key answers | Memoizes answers and registers them | presentingKeyAnswers(traversal commands) → key answers |
| `useReferenceableSpaces` · `packages/app/src/referenceable-spaces.ts:33` | Chooses whether an epoch needs a read and whether an answer is still current; failed latest read permits retry | Subscribes while shown, requests list, reports failures and stores answers | referenceableReadStep(previous read state, visibility, epoch or settlement) → next state and request/install outcome |
| `useResourcePlacement` · `packages/app/src/resource-placement.ts:158` | Chooses offered creation; interprets completion and focus; checks whether a drop matches the active drag | Runs placement and creation commands, stores and clears the drag, asks camera/focus continuation | placementOffer(offers for the surface, kind) → offer or absent; placementCompletion(outcome, focus) → notice or continuation; completePlacementDrag(active drag, drop facts) → matching drag or none |
| `useResourceRailActions` · `packages/app/src/resource-rail-actions.tsx:305` | Chooses which actions or accepted creation kinds are offered to a Resource | Binds command callbacks for that Resource | railOfferings(Resource, Availability, creation specifications) → action descriptors |
| `useResourcesDisclosure` · `packages/app/src/resources-disclosure.ts:72` | Chooses whether current disclosure survives Availability and how a new address reveals a row | Stores the result and exposes disclosure | resourcesDisclosureState(previous reveal and disclosure, Availability, address) → next state |
| `useSpaceAddresses` · `packages/app/src/space-addresses.ts:35` | Only applies. Dispatches a fixed clipboard/open action and returns the clipboard adapter's success | Builds URLs through the location adapter, writes clipboard status and binds actions | — |
| `useSpaceResourceTargets` · `packages/app/src/space-resource-targets.ts:73` | Chooses request set, invalidates stale reads and combines stored targets with live composed Spaces | Subscribes, fetches targets and stores results | targetReadStep(previous request, referenced Ids, composed Ids, settlement) → next request state and outcome; liveSpaceTargets(stored, composed targets, referenced Ids) → targets |
| `useSpaceResourceTargetTitles` · `packages/app/src/space-resource-targets.ts:221` | Only applies. Existing functions choose Title and selection labels | Binds the target reader and memoizes projections | — |
| `useAuthoringAvailability` · `packages/app/src/use-authoring-availability.ts:45` | Decides when a Replacement or lost Availability ends a chrome rename. The existing Availability rules are pure | Stores editing flags and returns Availability and setters | chromeTitleEditing(previous state, Replacement epoch, Availability) → next state |
| `useMapSurface` · `packages/app/src/use-map-surface.ts:25` | Combines exclusive work in this Space and across Open Spaces | Subscribes, calls surface and rendering operations, passes facts to Availability | mapSurfaceFacts(canvas facts, Space facts, own and aggregate work) → authoring facts |
| `useVisibleCentre` · `packages/app/src/visible-centre.ts:37` | Only applies. anchorAt owns the default anchor decision | Stores the latest centre callback and binds it to anchorAt | — |
| `useRoutedEdgeGeometry` · `packages/react-flow-adapter/src/RoutedEdge.tsx:123` | Only applies. Delegates geometry with default lane data | Reads attachment and calls routedEdgeGeometry | — |
| `useEdgeAttachment` · `packages/react-flow-adapter/src/RoutedEdge.tsx:207` | Chooses fallback, self-Edge or facing-Edge geometry | Reads source and target Flow nodes | resolveEdgeAttachment(endpoint Ids, measured rects, fallback) → attachment |
| `useConnectionEndEligible` · `packages/react-flow-adapter/src/connection-end-eligibility.ts:19` | Only applies. The eligibility provider decides which ends to offer | Calls mayOffer or returns the default for an absent provider | — |
| `useConnectionTargetProximity` · `packages/react-flow-adapter/src/connection-target-proximity.tsx:90` | Only applies. Reads membership in the provider's already computed set | Reads context and returns membership | — |
| `useResourceHost` · `packages/resource-api/src/view/host.tsx:60` | Only applies. Rejects a missing required provider | Reads context | — |
| `useRailBand` · `packages/resource-api/src/view/index.tsx:441` | Only applies. Reads a provided rail band | Calls useResourceHost | — |
| `useText` · `packages/resource-api/src/view/source-edited.tsx:154` | Chooses read demand, cache/URL match, and when refusal resets | Reads Assets, remembers successful text, notifies the editor and cancels stale replies | sourceTextState(previous read, URL, demand, cached text) → next read state and display; sourceTextShouldRead(demand, latest cached text) → read intent |
| `useScheme` · `packages/resource-api/src/view/source-edited.tsx:256` | Only applies. Reads actual scheme when requested and the DOM element exists | Installs document and preference listeners and stores the observation | — |
| `useDrawing` · `packages/resource-api/src/view/source-edited.tsx:302` | Chooses immediate, cached, pending or failed drawing and resets hidden failure | Runs drawer, stores answer, cancels stale draws | sourceDrawingState(previous success/failure, text, scheme, immediate answer) → next state and draw intent |
| `useConfirmation` · `packages/ui/src/EntityActionsMenu.tsx:196` | Chooses whether the latest press has report wording and what it says | Runs action, clears/arms timer, stores and announces report | confirmationReport(pressed token, latest token, wording, action Id, outcome) → report or null |
| `useJustSaved` · `packages/ui/src/PersistenceIndicator.tsx:95` | Decides whether a new persistence state starts the saved cue | Stores the next state and runs the expiry timer | savedCue(previous cue state, observed persistence) → next state |
| `useMapEmbedSlot` · `packages/ui/src/ResourceEmbedding.tsx:170` | Only applies. Reads the provided embedding slot | Reads context | — |
| `useComboboxAnchor` · `packages/ui/src/components/combobox.tsx:257` | Only applies. Allocates the anchor ref | Returns the ref | — |
| `usePluginAssets` · `packages/ui/src/plugin-assets.ts:24` | Only applies. Reads the provided Assets implementation | Reads context | — |
| `usePluginCatalog` · `packages/ui/src/plugin-catalog.tsx:489` | Only applies. Reads the provided catalog | Reads context | — |
| `usePluginEntry` · `packages/ui/src/plugin-catalog.tsx:492` | Only applies. Delegates kind lookup to catalogEntry | Reads the catalog | — |

## Component decisions

| Surface | Decisions to move out | Pure function boundary |
| --- | --- | --- |
| SpaceCanvas and EmbeddedMapAuthoring | Inclusive hit test for an embedded window. SpaceCanvas also chooses the first match in reverse draw order. | `pointInEmbeddedWindow(point, absolute origin, bounds)` → boolean. `topmostEmbeddedWindow(windows, point)` → last matching window or undefined. |
| SpaceCanvas | Clip geometry, file drop/paste routing, framing gestures, viewport-dependent placement and stale gesture handling. | Clip rect from origin and bounds. Drop decision from DOM target facts, embedding and Availability. Framing transition from previous gesture and event coordinates. Keep editor-camera paths out of scope. |
| EmbeddedMapAuthoring | Translates pointer coordinates and chooses gesture routes and editor draft handling. Closes the Connect list when authoring is withdrawn or its source stops being placed. | Embedded pointer facts from coordinates and authored camera. Move gesture/draft decisions into shared pure transitions when they match the root surface. `embeddedConnectionState(previous connection, availability, placed Resources)` → same connection or no connection. |
| ResourceNode | Resize geometry and overlay coordinates. | Resize decision from pointer, initial/current rect, zoom and limits → draft or no change. |
| CanvasCentre | Visible centre and target placement in Flow coordinates. | Centre geometry from canvas bounds, occlusion and viewport → centre and anchor. |
| CommandDock | Drag geometry and rename invalidation. | Drag update from pointer and Dock rect → position. Rename transition is listed under useDockRenaming. |
| ResourcesPopover | Overflow count, sort and visibility. | Resource display list from rows, sort keys and capacity → ordered rows and overflow. |
| NewResourcePreview | Preview position, size and scale. | Preview geometry from placement and viewport facts → style values. |
| NotesWindow and PresentingChrome | Translate movement index into an offset from the selected move. | `branchOffset(index, selectedIndex)` → signed offset. |

The ratchet inventory in the test identifies additional components and lines for follow-up. Its counts are a syntax proxy, not a classification of every render condition. Keep branches that only apply an outcome distinct from product policy.


## Implementation progress

The 42 tickets track specific extractions in draft PR #602. A resolved ticket means its named decision has moved and has direct tests. It does not mean all decisions in its hook or component have moved. [Ticket 04](issues/04-canvas-drop-routing.md) remains open for root-canvas drop routing. The [component ratchet inventory](component-sites.md) records remaining counted component sites at its stated commit. The gate reports current syntax counts, not counts of product decisions.

Three extractions started with no counted sites in their hook. Moving the drawn embedding report, Presenting key answers, and Map surface facts kept those ceilings at zero. Each has a direct test. The editor-camera files remain unchanged.
