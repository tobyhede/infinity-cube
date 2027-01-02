# Trace: Rendering

For audit only. Every source rule that feeds `../rendering.md` appears exactly once in §1 or §2, with one of five dispositions:
- **→ RD-n**: kept.
- **folded → RD-n**: the source restates or implies a kept rule.
- **dropped**: with the reason.
- **sent → DOC**: it belongs to another doc.
- **→ removed (drafting rule 6)**: presentation, not a requirement.

Where an ADR feeds RD only in part, only the parts the mapping tables send to RD are listed; the rest are traced by the doc named. §3 groups the sends by receiving doc. §3a lists every item other traces send here. §4 lists code-only rules. §5 holds code notes. §6 traces the sources added or changed on main after the baseline (`797b2908`), which the doc was brought up to on 13 November 2026; where §1 or §2 lands a baseline rule on a rule since rewritten or removed, §6 says where it now lands.

Abbreviations:
- "rN" is the Nth rule of an ADR as numbered in the rewrite's mapping tables (`map-*.md`). Those tables were never committed, so a number cannot be looked up, and the numbers do not follow the order of the ADR's text (0028's r1, "activation is not an Edit", is the second rule its text states). Resolve a row by its description, which names the claim, and find that claim in the ADR in `docs/adr/` or `docs/adr/superseded/`. Where a table gave no numbers, rules are named by their first words.
- "R" ids are the old contract `docs/agents/maps-and-graphs.md` at `797b2908`. "G§" is the old guide `docs/agents/rendering.md` at `797b2908`, by section and bullet.
- "DEC n" is a ruling in `../DECISIONS.md`. A ruling that changes what an accepted ADR decides is recorded as an ADR (DEC 1, C1 and C2 as ADR 0146; C3 as 0147; Navigation C2 as 0148; Rendering C1 as 0149; Space and Resources C1 as 0150; UI C2 as 0153; UI C3 as 0151; UI C4 as 0154; Storage S2 as 0152), and that ADR is what binds; `../DECISIONS.md`, "Rulings recorded as ADRs", lists them. A row below that says a rule was "struck" or "overruled" by a ruling means the ADR that records the ruling refines the source ADR.
- Docs: SR space-and-resources.md, MG maps-and-graphs.md, ED editing.md, ST storage.md, UI ui.md, NV navigation.md, GL `CONTEXT.md`, PROC process docs (AGENTS.md, workflow.md, anti-slop.md, build-tooling.md).

The rule ids in `../rendering.md` are append-only from this version on.

## 1. ADRs

| Source | Disposition |
|---|---|
| 0002 r1 a Map is distinct from how it is drawn; the drawing is no domain entity | folded → "What the canvas reads" (the canvas stores nothing) and RD-71 |
| 0002 r2 the seam between arranging and rendering is kept in code | folded → RD-71. The strategy seam itself is MG-68–MG-70 |
| 0002 several layouts and views; ELK presentation view | dropped: superseded (a Map is the only canvas context; no ELK) |
| 0003 r1 Graphs independent, may order a pair oppositely | sent → MG (MG-36) |
| 0003 r2 no code assumes one global order | folded → RD-32 |
| 0003 r3 drawing several Graphs must cope with conflicting orders | → RD-32 (lanes RD-37 are how pairs are drawn) |
| 0006s Closed Resource draws its Title, not content | → RD-1 |
| 0006s Closed Size a constant, not measured | sent → MG (MG-22). Declared geometry folded → RD-72 |
| 0006s Open one verb across kinds | sent → UI, MG |
| 0018 r1 new Space contents | sent → SR (via MG trace) |
| 0018 r2 the first Resource reads as centred | → RD-62 (stored at the origin; the opening fit centres it, audit-facts) |
| 0018 r3 empty repository starts from a new Space | sent → ST |
| 0024 presenting traverses; no deck; no `isLinear`; revisits | sent → NV |
| 0028 / R29 activation is emphasis, not filtering; every Graph drawn | → RD-29. Activation as navigation sent → NV; what writes `activeGraph` is MG (DEC 1) |
| 0033 four side handles; drag to a Resource | → RD-50 |
| 0033 Active Graph receives the Edge | sent → MG (MG-62) |
| 0033 handles coloured as the Active Graph | → RD-51 |
| 0033 route-less Space uses first palette colour / mints `Route 1` | dropped: every Map has a Graph (MG-34). The first-slot fallback survives as code → RD-51 |
| 0033 source handles on hovered or selected Resource | → RD-52 |
| 0033 seeking targets on every Resource for the whole drag | dropped: replaced by 0090 (→ RD-53) |
| 0033 self-Edges accepted | folded → RD-50, RD-53 |
| 0033 preview in Active Graph colour with a head | → RD-54 |
| 0033 on success the target becomes selected | sent → UI (per MG trace §3) |
| 0033 Edge rendering endpoints are not permanent controls | folded → RD-47 (no endpoint handles) |
| 0033 side is interaction geometry; Edge stores `{from,to}` | folded → RD-35, RD-50 |
| 0033 empty drop cancels; Option/Alt previews and creates | gesture and preview → RD-55. The Edit sent → MG (MG-63); the modifier key sent → UI |
| 0033 cancelled gesture changes nothing | folded → RD-55, RD-56 |
| 0033 Algorithmic View conversion; exact duplicate is a no-op | dropped: no Algorithmic View (MG); duplicate refused (DEC C3, MG-61) |
| 0035 r2 render adapter installs completed placement, then reports a completed fact | sent → ED (code note §5) |
| 0035 r8 React Flow adapter owns pointer attempts, transient node state, measurements, visual selection | → RD-75. "First Graph id minted only when its Edit succeeds" dropped: every Map has a Graph |
| 0035 r1, r3–7, r9 | traced by ED, NV |
| 0036 r1 click selects | sent → UI |
| 0036 r2 no pointer gesture on the body Opens | sent → UI |
| 0036 r3 double-click zoom off for the whole canvas | → RD-66 |
| 0036 r4 never wire click or double-click to Open | sent → UI |
| 0042 r1 drafts stay local to their surface | sent → ED |
| 0042 r8 every draft owner cancels on replacement | general rule sent → ED. The Edge gesture's own cancel triggers → RD-56 |
| 0042 r11 every new target-bound interaction handles replacement | sent → ED, PROC |
| 0042 other rules | traced by ED, NV |
| 0043 r1 never chain work on a camera Promise; sequence on the effect's timer | → RD-68 |
| 0043 r2 never `.catch` a camera Promise | folded → RD-68 |
| 0043 r3 `fitView` before `panZoom` is a caller ordering error | folded → RD-68 (caller's sequencing). Kept as a code note §5 |
| 0043 r4 re-verify on a pin move | → RD-70 |
| 0043 split presentation move timer | dropped: presenting no longer moves the canvas camera (0123) |
| 0047, 0050, 0067 UI foundation | sent → UI, PROC |
| 0048 surface decides commit and Escape | sent → UI |
| 0057 r3 application words codes at the conducting surface | sent → UI, ED |
| 0063 r2–5 CodeMirror behind `MarkdownSourceEditor`, key policy, no chrome, lazy | sent → UI (r1 to SR) |
| 0064 r1 Open draws content on the Resource where it sits; no covering surface; several Open | → RD-2 |
| 0064 r2 Open is authored per entry | sent → MG |
| 0064 r3, r4, r6, r7 Open/Edit/Save/Cancel controls, exits, one content edit | sent → UI |
| 0064 r5 Open Markdown via the shared sanitised renderer; editing swaps in the editor | renderer → RD-6. Editor sent → UI |
| 0064 r8 no `nowheel`, no 16:9, the camera does not follow | → RD-67 (its Edit exception is RD-61's wheel, DEC Rendering C1); no aspect constraint folded → RD-2; camera → RD-65 (RD-3 points to it) |
| 0064 r9 one Resource component, no second one for Open; kinds fill the content region | → RD-2 |
| 0064 derived displacement on Open | dropped: superseded by 0122 (only Resize displaces, MG-26) |
| 0065 Title one-activation control, F2, focus | sent → UI |
| 0068 r9 Opening a Space Resource embeds its selected Map | drawing → RD-59. Enter and new tab sent → NV |
| 0068 r19 an Entered Space has its own React Flow instance and camera | → RD-69 |
| 0068 other rules | traced by SR, NV, ED, MG |
| 0070 Target chosen once, never retargeted; ordinary Resource otherwise | sent → SR |
| 0070 Open Reference keeps its own Title, draws Target content read-only (single hop) | → RD-11 |
| 0070 Markdown Target drawn with no source editor | drawing folded → RD-11. No editor control sent → UI |
| 0070 Space Resource Target: draws content, cannot change its selection | sent → SR |
| 0070 renders through the Target kind's renderer, no Reference-specific renderer | folded → RD-11 |
| 0070 Close and Resize normal; Jump to Target | sent → MG, NV (Jump to Target not built) |
| 0073 Resource toolbar (role, roving tabindex, groups, order, focusable disabled) | sent → UI |
| 0082 command surface obligations | sent → UI; "selecting is navigation" sent → NV |
| 0083 Title Lines stored as one string; roles; `titleLines`/`titleName` | data sent → SR |
| 0083 the Resource draws the ladder, Open or Closed | → RD-12, RD-13 |
| 0083 lists and accessible names show the name; heading named by its lines; control wraps heading | sent → UI |
| 0083 search filters on the whole Title | sent → UI |
| 0083 an authored break is not a wrapped break; wrap within role; clamp counts visual lines per role | → RD-14 |
| 0083 a Title never resizes a Resource; clamped | → RD-15 |
| 0083 normalization, refusal code, multiline only on Resources, Reference default Title | sent → SR (Reference Title: 0089 wins, audit-facts) |
| 0083 Enter, Shift+Enter, Escape; field grows | sent → UI |
| 0084 a live resize previews only its own rect | → RD-57 |
| 0084 a drag authors the drop exactly; no `move` draft; dragged Resource displaces nobody | folded → RD-58, which points to MG-21 and MG-83 (MG-26 holds displacement) |
| 0084 other rules | traced by MG |
| 0086 only `positionedStrategy` at render; Auto-arrange; no routed output; grid stays; elkjs | sent → MG (MG-68–MG-71). "Nothing routes an Edge" → RD-32 |
| 0086 handle ids distinguishable per Resource per side | → RD-73 |
| 0086 hide a handle with opacity or visibility, never `display:none` | → RD-74 |
| 0086 declared geometry, never re-measured; no `useUpdateNodeInternals` | → RD-72 |
| 0086 `toNode` and the DOM together answer "empty canvas" | folded → RD-55 |
| 0086 per-Graph anchors spread evenly down the box | dropped: superseded by 0087 (four anchors) |
| 0087 four anchors, one per side, same as handles | → RD-33 |
| 0087 attaches to the facing side, from current positions; nothing stored | → RD-35 (rule RD-34) |
| 0087 per-Graph `::in`/`::out` family gone | dropped: describes a removal |
| 0087 anchors always render; hidden by opacity | folded → RD-33, RD-74 |
| 0087 anchor and affordance are separate layers | folded → RD-33, RD-52 |
| 0087 side chosen in the Edge component from live positions; rule pure | folded → RD-35; siting is a code note §5 |
| 0087 four fixed anchors, not a sliding point | folded → RD-33 |
| 0087 self-Edge gets a fixed loop | → RD-36 |
| 0087 `ConnectionMode` unchanged | dropped: no requirement |
| 0087 several Graphs on one pair draw over one another (accepted cost) | dropped: superseded by 0100 (lanes) |
| 0090 seeking handles only within proximity and eligible | → RD-53 |
| 0090 proximity 80, distance to bounds, 0 over body | folded → RD-53 |
| 0090 ineligible: no handles, not `isConnectableEnd` | folded → RD-53 |
| 0090 `isValidConnection` gates release | sent → MG (MG-59) |
| 0090 self-Edges legal; source eligible when near | folded → RD-53 |
| 0090 anchors still render on every Resource | folded → RD-33 |
| 0090 reconnect drag (sources when a `from` end moves) | dropped: there is no reconnection (MG-67, RD-47) |
| 0100 each Edge sharing a pair in its own lane, 8 apart | → RD-37; the spacing → removed (drafting rule 6) |
| 0100 Active Graph centred and connects; both directions split the centre | centre → RD-39; both directions superseded by 0143 → RD-85 |
| 0100 other Graphs below (right when stacked), one spacing further each | → RD-39 (one-way pairs only, per 0143) |
| 0100 trim a fifth at each end, along the curve, in geometry | in geometry → RD-38 (RD-40 removed, §6); the fraction and its measure → removed (drafting rule 6); superseded by 0143's ranked trims |
| 0100 only the connecting Edge carries an arrowhead | dropped: superseded by 0105 (→ RD-43) |
| 0100 non-active stops short even alone; with no Active Graph nothing stops short | dropped: superseded by 0143 (§6); RD-40 removed |
| 0100 lanes parallel, never fanned | folded → RD-37 |
| 0100 lanes decided in the projection; activation moves lanes; sign is the screen's; drag carries lanes | → RD-39 (siting is a code note §5) |
| 0100 Active Graph painted last; others recede by opacity, narrower stroke | folded → RD-29; opacity and stroke width → removed (drafting rule 6) |
| 0100 lane as a translate of the anchors | dropped: superseded by 0103, except as the fallback (→ RD-41) |
| 0102 commands in `NodeToolbar`, when drawn, click selects first, right-click menu, keyboard reach (not built, DEC 6) | sent → UI |
| 0102 kind glyph on the Resource at top-right; Open draws none | → RD-9; the corner → removed (drafting rule 6) |
| 0102 band shrinks to the glyph's room | folded → RD-9 (code note §5) |
| 0102 without an adapter the toolbar draws in the band | sent → UI |
| 0102 `@project/ui` names no React Flow type | sent → UI |
| 0103 lane is the lone curve offset along its normal | → RD-41 |
| 0103 offset drawn over the pair's span; bridges outside | folded → RD-41 |
| 0103 span per pair, so lanes never cross | folded → RD-41 |
| 0103 no span: whole pair falls back to the translate | folded → RD-41 |
| 0103 lanes parallel, never fanned | folded → RD-37 |
| 0103 ends and heads where a translate puts them; sign convention; label at offset midpoint; trim along the lane | → RD-42 (trim folded → RD-38; sign folded → RD-39, and for a two-way pair superseded by 0143 → RD-85) |
| 0103 self-Edge lanes unchanged | folded → RD-42 |
| 0104 render id `${graphId}::${from}::${to}`; Title no part of identity | → RD-31 |
| 0104 Edge Title, `titleHidden`, refusals, no per-Edge style, no reconnect | sent → MG (MG-57, MG-64–MG-67); "Title not Label" sent → GL |
| 0104 what a long Title does on a short Edge is the canvas's | → RD-46 |
| 0105 every Edge draws its Graph's head shape at its `to` end | → RD-43 |
| 0105 no `none`, no tail, no per-Edge override; optional, `arrow` default | sent → MG (MG-50) |
| 0105 every drawn Edge carries it, stop-short included, at the Edge's opacity | folded → RD-43; the opacity → removed (drafting rule 6) |
| 0105 four shapes, distinct at small zoom, drawn from one glyph in `@project/ui` | → RD-45 |
| 0105 markers once per canvas in hidden `<defs>`, keyed by Graph id, sized in stroke widths | → RD-44; the sizing → removed (drafting rule 6) |
| 0105 Graph menu Shape… | sent → UI |
| 0105 legend mark beside every Graph title (key, Dock, Open Space Resource) | → RD-49 |
| 0105 connection preview draws the joined Graph's head shape and colour | → RD-54 |
| 0105 vocabulary (tail, head, head shape, marker) | sent → GL |
| 0106 kind, URL, store, replace, Title as text alternative, creation | sent → SR, ST |
| 0106 Open, its content is its image | folded → RD-4 |
| 0106 natural size measured on set; first Open sizes from it | dropped: first-Open sizing superseded by 0122. The recorded natural size has no reader (audit-facts); sent → SR |
| 0106 an image that will not load is not a refusal; still Opens | drawing → RD-7; validity sent → SR (SR-27, pointed to from RD-7) |
| 0110 axis = larger gap; side = sign of centre difference on that axis | → RD-34 |
| 0110 self-Edge takes its fixed loop (Right to Top) first | → RD-36 |
| 0110 centre-vector rule rejected | dropped: rejected alternative |
| 0112 a drawn Map offers every command; policy; occurrences; holds; notices; navigation held; never contains its own Map | sent → SR, NV, ED, UI |
| 0112 per drawn Map: the render adapter; occurrence names ids | → RD-31, RD-59 |
| 0112 recorded difference: one camera | → RD-59 |
| 0112 recorded difference: a cross-drawing connection is refused | sent → MG (MG-59), UI (wording) |
| 0114 canvas facts follow resolved content (embeds a Map, content area) | → RD-77 |
| 0114 first-Open size and resize floor from content | dropped: superseded by 0122 |
| 0114 a Reference's kind decides only content actions (none) | sent → SR, UI |
| 0114 kind glyph decided by stored kind | → RD-9 |
| 0121 set, storage, only Ur, optional, Remove forgets | sent → MG (MG-29–MG-31) |
| 0121 drawn at the rect; changes no rect; proportional fill; pill half-circles; side midpoints | → RD-16 (rect rule MG-32) |
| 0121 Title centred in the inscribed rectangle, clamped | → RD-17; the centring → removed (drafting rule 6) |
| 0121 selection ring follows the outline | → removed (drafting rule 6) |
| 0121 Ur Resource draws no glyph | folded → RD-9 |
| 0121 Shape drawn Open and Closed alike | dropped as stated: an Ur Resource is never Open (MG-28). "Drawn at every size" → RD-16 |
| 0121 resize control at the rect's bottom-right | sent → UI |
| 0121 presented Resource is the rectangle | sent → NV |
| 0121 Shape choice on the rail (`ChoiceMenu`) | sent → UI |
| 0121 embedded Map draws Shapes | → RD-19 |
| 0122 entry shape, Resize only, one floor, `open` optional, only Resize displaces | sent → MG |
| 0122 content adapts: document scrolls, picture scales down, embedded Map fits | picture → RD-4. Document and embedded Map → RD-5: DEC Rendering C1 clips both on the canvas and places an unframed drawn Map at authored scale instead of fitting it (the placement moved there from RD-60) |
| 0122 resize control on the selected Resource; one control; no keyboard resize | sent → UI |
| 0122 a selected non-rectangle Shape draws a thin frame at its rect | → RD-18 |
| 0123 Stage, canvas inert while presenting, no presenting camera | sent → NV |
| 0129 Presentation Notes | sent → NV |
| 0135 in a Graph = Edge endpoint | sent → MG (MG-33) |
| 0135 border is the Graph's colour | → RD-23 |
| 0135 recede: solid face, border half-mixed, Title/rail/content half opacity; interactive | → RD-24; the border mix and half opacity → removed (drafting rule 6) |
| 0135 full strength while hovered, focused, selected, edited, offered as a connection end | → RD-25 |
| 0135 nothing recedes while the Active Graph has no Edges | → RD-26 |
| 0135 only border and outline take colour; handles and underline in Active colour | handles → RD-51; the rest (RD-27) → removed (drafting rule 6) |
| 0135 change of Active Graph fades on hover timing | RD-28 → removed (drafting rule 6); conflict C2 closed |
| 0135 every drawn Map by its own Active Graph; Stage unchanged | → RD-81; Stage sent → NV |

## 2. Guides and the old contract

| Source | Disposition |
|---|---|
| G§Edge Authoring b1: four handles coloured as the Active Graph; source reveal on hover or selection, withheld while dragged or resized | → RD-50, RD-51, RD-52 |
| G§b1 resize control only on a selected Resource; frame on a selected Shape | control sent → UI; frame → RD-18 |
| G§b1 seeking handles: 80 units and `edgeEligibility` | → RD-53 |
| G§b1 Connect to Resource, keyboard form, `connectChoices`, continues selected and focused | sent → UI |
| G§b1 every gesture writes to the Active Graph; `map-active-graph-required` | sent → MG (MG-62) |
| G§b1 Alt empty-drop create-and-connect | → RD-55 |
| G§b1 no reconnection; `edgesReconnectable={false}`; no endpoint anchors | → RD-47 |
| G§b1 Add Resource, `C`, Backspace/Delete, Delete from Space | sent → UI |
| G§b1 four handles are anchors everywhere, affordances only where authorable | folded → RD-33 |
| G§b2 Edge Authoring module, render adapter authority, selection folding, Edge subject is the domain triple, continuation spent a commit later, commands context, delete keys, `queued` | Edge subject and id → RD-31. Rest sent → ED, NV, UI; code notes §5 |
| G§b3 Edge chrome: `EdgeTitle`, `EdgeToolbar`, reveal, keyboard, legend in `GraphHud` | Title drawing → RD-46, RD-47; key → RD-48. Toolbar, reveal, keyboard and Title editing sent → UI (UI-78–UI-82, pointed to from the Edge Titles section) |
| G§b4 structured refusal across Edge Authoring | sent → ED, UI |
| G§b5 0042 draft invalidation (Map, Active Graph, epoch, subject) | Edge gesture → RD-56; epoch sent → ED |
| G§b6 controls reach `CanvasResource` (now `PluginResource`) only with their operation | sent → UI (code note §5) |
| G§b7 content resolves once through the kinds; display `closed`/`open`/`editing`; a drawn Resource names nothing outside itself; glyph on every kind but Ur | resolution sent → SR; drawing → RD-11, RD-77; "names nothing outside itself" → RD-78; glyph → RD-9, RD-9 |
| G§b8–b10 drag lean as a rigid motion; Edges follow; clip turns with it; `nodeLookup`; angle written once | the lean → removed (drafting rule 6); the rigid motion and Edges following → RD-21 (code only). Mechanics are code notes §5 |
| G§b11 resizing is one canvas draft; preview only the resizing Resource; no `move` draft; floor; no snap | preview → RD-57; drag → RD-58; floor sent → UI (MG-82); displacement sent → MG |
| G§Strategy b1–b3 strategy contract in `graph`; `Placement` construction closed; `canvasProjection` pure | sent → MG (MG-68–MG-70); code notes §5 |
| G§Handle b1 four anchors = handles; no per-Graph family | → RD-33 |
| G§Handle b2 side chosen in the Edge component, not the projection | folded → RD-35 (code note §5) |
| G§Handle b3 gap axis, centre-difference side | → RD-34 |
| G§Handle b4 self-Edge first | → RD-36 |
| G§Handle b5 an Edge names no handle; all four of each role on every Resource; embedded clip slack | → RD-33; slack is a code note §5 |
| G§Handle b6 anchor is not an affordance; `data-connection-authoring` | folded → RD-52 |
| G§Handle b7 never `display: none` | → RD-74 |
| G§Handle b8 declared, never re-measured | → RD-72 |
| G§Handle b9 `anchorPoint` and `declaredHandles` share `AUTHORING_HANDLE_DIAMETER` | → RD-35 (outer rim) |
| G§Handle b10 `toNode` and the DOM; `dropTarget` | → RD-55 |
| G§Handle b11 the anchor set changes where an Alt drop authors | folded → RD-55 |
| G§Camera b1 issued, never awaited, never contained; where camera commands live | → RD-68 |
| G§Camera b2 `maxZoom` raised to 16 | → RD-64 |
| G§Camera b3 presenting on the Stage; fullscreen; chrome; presenting keys | sent → NV, UI |
| G§Camera b4 rehearsal notes | sent → NV |
| G§RF b1 pinned to 12.11.2 | → RD-70 |
| G§RF b2 React Flow's docs as reference (`llms-full.txt`) | sent → PROC: tooling guidance, not product |
| G§RF b3 every drawn Map uses `createMapSurface`; holds; root canvas reads its surface | one drawing → RD-59; policy and holds sent → SR, NV; prop set is a code note §5 |
| G§RF b4 an invariant from a canvas gesture is reported, not thrown | sent → ED (ED-79, bug: code differs, ruling Editing C3) |
| G§RF b5 React Flow's interaction model is the default; arrow-key deviation | principle → RD-76; arrow keys sent → UI |
| G§RF b6 head markers once per canvas | → RD-44 |
| G§Overlay activation is emphasis, not filtering | → RD-29 |
| G§Overlay Space-level `graphs` rejected at intake | sent → ST |
| G§Overlay nothing routes; a back-edge draws as a curve | → RD-32 |
| G§Overlay tracked fixture shape | sent → PROC (test data, `packages/app/README.md`) |
| R29 receding and colour (via MG trace) | → RD-23–RD-26 |
| R40 "a resize preview shows only the resizing Resource" (via MG trace) | → RD-57 |
| R48 Shape changes no rect; proportional; midpoints; Title inscribed; no glyph; ring | → RD-16, RD-17, RD-9; the ring → removed (drafting rule 6) |
| R49 Shape at every size; resize control; presented is the rectangle | → RD-16; control sent → UI; presented sent → NV |
| R50 embedded Map draws Shapes | → RD-19 |

## 3. Sent to other docs

**maps-and-graphs.md (MG):** 0003 r1; 0006s Closed Size constant; 0033 Active Graph receives the Edge, and the Alt-drop Edit; 0064 r2; 0084 drag and displacement rules; 0086 strategy rules; 0090 `isValidConnection` (MG-59); 0104 Edge data rules; 0105 head-shape data; 0112 cross-drawing connection refused; 0121 Shape data; 0122 size and Open data; 0135 "in a Graph"; G§b1 Active Graph write target; G§Strategy.

**space-and-resources.md (SR):** 0018 r1; 0070 Target immutability and Space Resource Target; 0083 Title Lines as data and normalization; 0106 kind, URL, recorded natural size (no reader) and load failure validity; 0112 policy, occurrences and "never contains its own Map"; 0114 content actions; G§b7 content resolution.

**editing.md (ED):** 0035 r2; 0042 r1, r8 (epoch), r11; 0057 r3 (outcome side); G§b2 lifecycle; G§b4 refusals; G§b5 epoch; G§RF b4 invariants reported (ED-79, bug: code differs, ruling Editing C3).

**storage.md (ST):** 0018 r3; G§Overlay Space-level `graphs` rejection.

**ui.md (UI):** 0006s Open as one verb; 0033 target selected after a connection, modifier key; 0036 r1, r2, r4; 0047, 0050, 0067; 0048; 0057 r3 wording; 0063 r2–5; 0064 r3–r7 controls and exits; 0065; 0070 no editor control on a Reference; 0073; 0082; 0083 names, search, keys; 0102 toolbar, keyboard reach (not built, DEC 6), `renderToolbar` seam; 0105 Graph menu; 0112 refusal wording; 0114 content actions; 0121 resize control and Shape choice; 0122 resize control; G§b1 Connect to Resource and key commands; G§b3 Edge toolbar, reveal and keyboard; G§b6 controls carry their operation; G§b11 resize floor; G§Camera b3 presenting keys; G§RF b5 arrow keys; RD-64 zoom control (UI-96).

**navigation.md (NV):** 0024; 0028 activation as navigation; 0068 r9 Enter and new tab; 0070 Jump to Target (not built); 0082 selecting is navigation; 0121 and R49 presented rectangle; 0123; 0129; 0135 Stage unchanged; G§Camera b3, b4; 0112 holds.

**CONTEXT.md (GL):** 0104 "Title not Label"; 0105 vocabulary.

**PROC:** RD-70's upgrade checklist (move both manifests together, then revalidate in a real browser handle resolution, consecutive connections, warning #008 and the camera-Promise facts of RD-68) belongs in build-tooling.md; 0042 r11 checklist; 0047, 0050, 0067 enforcement; G§RF b2 docs guidance; G§Overlay fixture.

## 3a. Items received from other traces

Every item another trace sends to rendering, with where it landed.

**From `trace/maps-and-graphs.md`:**

| Item | Disposition |
|---|---|
| R29, 0028 activation is emphasis; every Graph still drawn | → RD-29 |
| 0135 colour and receding | → RD-23–RD-26, RD-81; RD-27 and RD-28 → removed (drafting rule 6) |
| R48–R50, 0121 drawing (Title layout, no glyph, ring, Shapes at every size, embedded Shapes) | → RD-16–RD-19, RD-9; the ring → removed (drafting rule 6) |
| 0003 r3 | → RD-32 |
| 0018 r2 opening fit | → RD-62 |
| 0084 resize preview | → RD-57 |
| 0086 handle rules | → RD-72–RD-74, RD-55 |
| 0033 gesture and preview | → RD-50–RD-56 |
| 0105 markers and legend | → RD-43–RD-45, RD-49, RD-54 |
| 0104 render id | → RD-31 |

**From `trace/space-and-resources.md`:**

| Item | Disposition |
|---|---|
| 0009 "same content again" signal | folded → RD-9 (the glyph tells a Reference from its Target) |
| 0114 glyph by stored kind | → RD-9 |
| 0051 r4 drawing (a kind does not vary geometry) | folded → RD-4, RD-77 |
| 0068 r19 and the compound canvas (one camera) | → RD-59, RD-69 |
| 0070 r6 renderer reuse | → RD-11 |
| 0083 r6, r9, r10 ladder, clamp, no resize | → RD-12–RD-15 |
| A Space Resource with no framing is placed in its window | → RD-5: at authored scale from its Resources' top-left, not fitted (DEC Rendering C1) |

**From `trace/navigation.md`:**

| Item | Disposition |
|---|---|
| 0068 r19 entered camera | → RD-69 |
| 0112 one camera | → RD-59 |
| Emphasis (old guide line 62) | → RD-29 |
| Where an entered Space's camera starts (`cameras.test.tsx`) | → RD-63 |

**From `trace/editing.md`:**

| Item | Disposition |
|---|---|
| 0035 r8 the adapter owns pointer attempts, transient node state, measurements, visual selection | → RD-75 |

**From `trace/storage.md`:**

| Item | Disposition |
|---|---|
| How a stored image is fitted (0106) | → RD-4 |

**From `trace/ui.md`:**

| Item | Disposition |
|---|---|
| 0064 r1, r5 (renderer), r8, r9; G7 no `nowheel`, 16:9 or camera follow | → RD-2, RD-6, RD-67, RD-65 |
| G29 Markdown is sanitised | → RD-6 |
| G30 Open-Resource movement and motion token | RD-79 → removed (drafting rule 6) (RD-3 and RD-22 keep the rest) |
| G26 Resource text contrast to WCAG AA | → RD-80 |
| 0102 kind glyph placement; G18 Shape glyph geometry, no glyph on Ur | placement → removed (drafting rule 6); → RD-9, RD-17 |
| 0105 legend mark, markers, connection preview | → RD-43–RD-45, RD-49, RD-54 |
| 0036 handle reveal on selection; 0033 gesture | → RD-52, RD-50–RD-56 |
| The Edge-chrome bullet: point to UI for the Edge controls | pointer under "Head shapes, Edge Titles and the Graph key" and in "Not here" (UI-78–UI-82) |

## 4. Code only

Kept under drafting rule 5 (code plus a test, contradicted by nothing):
- RD-7 the image skeleton and failed state naming its URL.
- RD-8 the Close fade and reduced motion → removed (drafting rule 6).
- RD-10 the Reference Resource's distinct border at rest → removed (drafting rule 6); the glyph (RD-9) tells a Reference apart. Its solid border while hovered, selected or dragged (`ui/src/target-canvas.css`) is untested and cut from the rule (§5).
- RD-12 the rung weights, same ink, and the `title`/`subtitle`/`caption` roles → removed (drafting rule 6).
- RD-15 three visual lines of a single-line Title. The per-Shape ceiling numbers are untested and kept as a code note (§5).
- RD-20 distinct rest, selected and dragging treatments.
- RD-21 the drag lean → removed (drafting rule 6); the drawn Map moving rigidly with it stays.
- RD-22 no animation while dragged or resized. No animation in from the origin → removed (drafting rule 6).
- RD-29 "no Edge animates" → removed (drafting rule 6).
- RD-46, RD-47 Edge Titles as drawn (only the Active Graph's; fitted at rest; hidden and dimmed). The fit constants → removed (drafting rule 6) (code note §5).
- RD-48 the Graph key.
- RD-56 the Edge gesture's cancel triggers.
- RD-60 drawn-Map zoom scales positions, not Resources.
- RD-61 dragging pans and the wheel zooms a drawn Map in Edit, writing framing; the extent is DEC Rendering C1.
- RD-61 when a pending zoom or a held drag is dropped (another Map or Graph chosen, even if taken back, or another drawing replacing the embedding): code and tests (no ADR), `app/test/map-embedding.test.ts`.
- RD-67's exception: the wheel over a drawn Map in Edit stops at that drawn Map (untested, `SpaceCanvas.tsx` `onWheel`).
- RD-63 an entered Space opens at its framing.
- RD-65 fitting a Resource reached by URL.
- RD-51 the first palette colour for handles with no Active Graph.
- RD-58 no completed move for a drag that returns to its start.

## 5. Code notes

- The facing side is chosen in the Edge component (`useEdgeAttachment` in `react-flow-adapter/src/RoutedEdge.tsx`) because the projection does not re-run during a drag; the rule is the pure `facingSides` in `edge-attachment.ts`.
- Lanes are decided in the projection (`graphLanes` in `edge-lanes.ts`, copied onto each Edge by `projectGraphEdges`), which alone sees every Edge of a pair; `laneBezier` draws them. Constants: `ACTIVE_LANE_SPACING = 12` beside the Active Graph's Edge and `GRAPH_LANE_SPACING = 8` elsewhere; each rank past the first in a direction leaves `END_TRIM_INCREMENT = 0.1` more of its length undrawn at each end, up to `MAX_END_TRIM = 0.3`. A lane's `side` is `screen` for a one-way pair and a loop, and `travel` for a two-way pair, where a positive offset is the Edge's left as it travels.
- Receding Edges (ADR 0143): while a Graph is active the others are hairlines, `RECEDING_STROKE_WIDTH = 1` at `OTHER_GRAPH_OPACITY = 0.8`, ending in a `small` head of fixed size; the Active Graph's Edges keep a 3-unit stroke and a `full` head sized in stroke widths; with no Graph active every Edge is a 2-unit line at full strength with a `full` head (`projection.ts`).
- Head markers: `graphHeadMarkerId` is `graph-head-<graphId>` for a `full` head and `graph-head-<graphId>-small` for a `small` one, unprefixed because a page draws Graph Edges in one `<ReactFlow>`; a second flow drawing Graph Edges would need ids namespaced per flow.
- Camera numbers: `OVERVIEW_FIT = { padding: 0.2, maxZoom: 1 }`, `MAX_ZOOM = 16`, `minZoom={0.2}` (untested) in `app/src/camera.ts` and `SpaceCanvas.tsx`. `fitView` runs only when the canvas has no opening framing.
- Framing gestures on a drawn Map in Edit are the Map embedding gesture handlers in `SpaceCanvas.tsx`: pointer drag pans and persists on release; the wheel listener runs in capture, stops propagation and persists after a 160 ms debounce.
- Camera command sites: `components/cameras.tsx`, `components/CanvasContinuation.tsx`, `react-flow-adapter/src/ZoomSlider.tsx`, and `SpaceCanvas`'s `fitView` prop. `fitView` before `panZoom` exists hangs; nothing calls it that early.
- Handle geometry: `declaredHandles` and `anchorPoint` both read `AUTHORING_HANDLE_DIAMETER` (24), so an Edge lands on the rim React Flow resolves. An embedded Resource's clip leaves half a handle diameter of slack.
- React Flow's `connectionRadius` is 20 at the pinned release; `dropTarget` and `newResourceDrop` in `app/src/edge-authoring.ts` compose the connection target with the DOM element.
- The drag lean: `CANVAS_RESOURCE_DRAG_TILT_DEGREES` in `@project/ui`, written once; the dragged Resource comes from React Flow's `nodeLookup`; the embedded canvas leans one frame late.
- `canvasProjection` is pure and tested in Node; the render adapter (Zustand) holds the published projection and the canvas selection.
- `ResourceNodeData` carries operations, never capability flags (`projection-types.test.ts`).
- The kind glyph is each plugin's own, drawn on its Closed face. The host's treatment for a Resource whose plugin declares a content Target (the Reference's dotted border and badged glyph) is keyed on that declaration (`data-shows-target`, `ui/src/target-canvas.css`), never on a kind.
- 0122's "embedded Map fits" and Markdown "scrolls" are overruled by DEC Rendering C1 (RD-5). An unframed drawn Map's origin is the least `x` and `y` of its Resources, read once in `EmbeddedMapAuthoring.tsx` (`useState`).
- Title ladder ceilings (`--canvas-resource-title-ladder-lines` in `ui/src/canvas-resource.css`): 4 in the rectangle, 3 in an ellipse or pill, 2 in a diamond. Only the base token is tested.
- Lane span (`laneBezier`): the widest stretch around the curve's midpoint that bends no tighter than twice the pair's reach (how far out its outermost lane runs) and at whose ends the offsets at the reach lie ahead of the anchors along the facing axis; outside it, one cubic bridge per end. Each lane carries its pair's reach (`laneReach`).
- A Reference Resource's border turns solid while hovered, selected or dragged (`ui/src/target-canvas.css`); untested, so not a rule.
- Edge Title fit constants in `ui/src/edge-title-room.ts`: `EDGE_TITLE_CEILING` 224, `EDGE_TITLE_CLEARANCE` 28, `EDGE_TITLE_BOX_CHROME` 26, `EDGE_TITLE_LEAST_TEXT` 34.
- The URL reveal calls `fitView({ nodes: [node], padding: 0.5, duration: 0 })` with no `maxZoom` (`CanvasContinuation.tsx`).
- Active Graph fade: content opacity transitions over `--resource-placement-duration * 0.4` (presentation; C2 closed by drafting rule 6).
- A plugin's drawing is `PluginResource` on a Map and `PresentedPluginResource` on the Stage and in Full View (`ui/src/`); its failure boundary is `ResourceFailureBoundary.tsx`; a Reference's embedding is `ResourceEmbedding.tsx`; an Open Space Resource's Map is drawn over its rect as sibling nodes by `app/src/components/CanvasMapEmbed.tsx`, publishing into `app/src/map-embedding/map-embeddings.ts`.

## 6. Sources added or changed on main

The ADRs below are in `docs/adr/` and bind; this section records where the snapshot restates them. "G′" is main's old guide `docs/agents/rendering.md` as main left it, at `d14ff974`.

| Source | Disposition |
|---|---|
| 0142 the canvas owns the rect; the plugin owns every pixel inside its outline; no shared drawing a plugin fills | → RD-82, RD-2 |
| 0142 a plugin may declare its outline; the canvas strokes the border and the selection ring on it and applies receding, for every plugin | → RD-82. The ring's colour → removed (drafting rule 6) |
| 0142 Image Resource is its picture; Open and Closed stop being the application's | → RD-4, RD-1. Which plugin keeps Open sent → MG (MG-27, MG-28) |
| 0142 a plugin's glyph is its own; a host treatment keyed on a declared Target, never on a kind | → RD-9. The dotted border and badge → removed (drafting rule 6) |
| 0142 each Resource inside its own failure boundary | → RD-83 |
| 0142 embedding is host-owned: a Resource drawn by its own plugin; a Reference embeds its Target passing its Title and rename, so at most one Title draws; a Reference to an Image is a picture; a Space drawn as one of its Maps, its `defaultMap` where no view is given; recursion and a deleted Target guarded | → RD-11, RD-77, RD-59. The chooser, its commit and authoring under a Claim sent → SR, UI |
| 0142 a kind with no plugin is drawn by the default plugin | → RD-84. Intake, Import and Export sent → SR, ST |
| 0142 the host hands every plugin the Markdown renderer and source editor | renderer → RD-6. Editor sent → UI |
| 0142 a size hint, which the canvas floors, caps and applies with displacement | sent → MG (MG-88, since removed: nothing carries a size hint) |
| 0142 rejected: every plugin draws its border and ring; a ring on the rect with a plugin opting out; a layered helper drawing a titled rectangle | folded → RD-82 |
| superseded 0137 Open and expand; the camera frames the expanded Resource | dropped: superseded by 0142. Its camera move is not kept: RD-65 (the camera never follows an Open) |
| 0139 the selection ring is the border drawn again outside it, in the border's colour, in every theme | → removed (drafting rule 6): the ring's colour and weight. That the host draws the ring on every plugin's outline → RD-82 |
| 0139 selection is told by the double border and the anchor handles | handles folded → RD-52; the border → removed (drafting rule 6) |
| 0140 a presented Space Resource draws its Map | sent → NV |
| 0143 each direction of a pair ranked on its own: Active Graph first, then Graph order | → RD-38 |
| 0143 the first runs anchor to anchor; each further one a trim increment shorter, up to three tenths; an Edge alone in its direction is full length | → RD-38; the increments → code note §5 |
| 0143 a one-way pair keeps 0100's layout on 0103's screen side | → RD-39 |
| 0143 a two-way pair stacks each direction on its own left of travel, half a gap from the centre | → RD-85 |
| 0143 an Active Graph running both ways is one line with a head at each end | → RD-85 |
| 0143 the gap beside the Active Graph's Edge is 12, every other 8 | the clearance of the Active Graph's head → RD-85; the numbers → removed (drafting rule 6), kept as a code note §5 |
| 0143 receding Edges are hairlines with a small head of fixed size | → removed (drafting rule 6). One marker per head size → RD-44 |
| 0143 a two-way offset is relative to travel, turned into a screen side while drawing, so it holds mid-drag | → RD-85 |
| 0143 loops nest outwards, Active Graph innermost | → RD-86 |
| 0143 activating a Graph brings its Edges to the centre | → RD-39 |
| 0143 rejected: every inactive Edge stopping short; ranking a pair as a whole | folded → RD-38 |
| G′ Edge attachment: centres level on the chosen axis take the sign on the other, so an Edge and its reverse face opposite ways | → RD-34 |
| G′ Lanes bullet (ADR 0143) | → RD-37, RD-38, RD-39, RD-85, RD-86; constants → code note §5 |
| G′ head markers at the Edge's head size (`full`, `small`) | → RD-44 |
| G′ every kind drawn by its plugin through `PluginResource`; Open and Close a plugin's Map commit; Markdown edit and Image Replace each under a Claim inside its rect | → RD-82, RD-2. Claims sent → ED |
| G′ a presented Resource scrolls only where a horizontal rule marks further content | sent → NV |
| G′ the Presenting commands answered by the key dispatcher | sent → NV, UI |
| G′ its plugin surfaces claim on the page's one plugin gate | sent → ED |
| 0084, 0093, 0100, 0103, 0105 and others: "Refined by" lines naming 0142 and 0143 | dropped: status lines, no rule |
| Code only (drafting rule 5): a plugin drawn bare at rest draws no border while unselected and in no Graph; a picture the browser already holds draws at once; a throwing plugin is drawn again once the Space is replaced or its Map content changes | → RD-82, RD-7, RD-83 |
| RD-4 "never enlarged" (from 0122 "a picture scales down") | → removed (drafting rule 6): how far a picture scales inside its rect is CSS (`object-fit: contain` in `plugin-image/src/view.tsx`). That the picture is drawn whole stays in RD-4 |

## 7. ADRs with one disposition throughout

Added 15 November 2026. These ADRs had no row in any trace. Each has one outcome throughout, so each takes one document-level row. A superseded ADR is history: its successor carries whatever survives, and the successor's rows are the ones to read.

| Source | Disposition |
|---|---|
| 0011 (superseded) opening a card shows its Markdown source | historical: superseded by 0064 (Open expands in place, editing is separate), traced in §1 |
| 0021 (superseded) routes are authored as React Flow edges with neutral handles | historical: superseded by 0033 (spatial handles in the Active Graph's colour), traced in §1 |

## Refresh to `a0f5066` (21 November 2026)

The snapshot marker moved from `3244b74` to `a0f5066` and to accepted ADRs through 0166. Each ADR accepted above the old marker was read for rules this doc owns, and the product code merged since `3244b74` was read for behaviour this doc states. ADR 0163 is proposed and is not incorporated (drafting rule 3).

| Source | Disposition |
|---|---|
| 0158 an Open Mermaid Resource inserts the SVG Mermaid answers, sanitised by Mermaid at `strict`; it does not draw through the host's Markdown renderer | → RD-6 |
| 0157 | reviewed, no rule here: WebKit joins Chromium under the browser floor; restated in UI-110 |
| 0159 | reviewed, no rule here: intake refusals for a repeated Resource id and order-independent answers; restated in SR-6, SR-30, MG-86 and ST-117 |
| 0160 | reviewed, no rule here: JSON text holding a lone surrogate is refused at Import and at a commit; restated in Storage (ST-22, ST-77, ST-118, ST-119) |
| 0161 | reviewed, no rule here: hosts refuse a cross-site change with 403 `forbidden`; restated in ST-123 |
| 0162 | reviewed, no rule here: every host locks the directory it runs; restated in ST-124 |
| Code since `3244b74`: Mermaid's theme set in Mermaid's settings before each draw rather than appended to the source; no draw while Closed; a failed draw retried on the next Open | → RD-6 and SR-67, updated in the same change (`647232d`) |
| 0164 the word ADR 0164 retires names nothing: a person is shown a Space; the directory, its run, origin and lock are an Aggregate; what is presented is a presented Graph, one run through it a presentation | reviewed, no rule here: this doc used none of the retired word. The terms → GL (`CONTEXT.md`) |
| 0166 | reviewed, no rule here: a preview build makes no compatibility promise; restated in ST-36 |
| Code since `17aab57`: PR 504 (ADR 0164's rename sweep) and PR 511 (preview builds, `infinity-cube init`, the release workflow) | no behaviour this doc states |

## Refresh to `f6e01b9` (21 November 2026)

The snapshot marker moved from `a0f5066` to `f6e01b9`; the highest accepted ADR is still 0166. Each change main merged between them (PR 506, PR 502) was read for behaviour this doc states.

| Source | Disposition |
|---|---|
| 0165 | reviewed, no rule here: Prisma Next and `sqlx` apply one schema history in two encodings, held equal by tests; restated in ST-125 |
| Code since `a0f5066`: PR 506 (the plain-SQL migrations under `migrations-sql/` and their tests) and PR 502 (the README's Running and SQLite sections, the `infinity-cube` plugin skills, and Storage ST-126–ST-128) | no behaviour this doc states |

## Refresh to `3f6aa29` (24 November 2026)

The snapshot marker moved from `f6e01b9` to `3f6aa29` and to accepted ADRs through 0172; no ADR 0170 is on main at that commit. Each ADR accepted above the old marker was read for rules this doc owns, and each change main merged since `f6e01b9`'s refresh (PR 503) was read for behaviour this doc states.

| Source | Disposition |
|---|---|
| 0167 | reviewed, no rule here: the desktop application has no home window, opens folders from native menus and creates a Space only when asked; restated in ST-121 and UI-8 |
| 0168 | reviewed, no rule here: each platform's standard menus, Help in the system browser, one update check at a time; restated in ST-121 and UI-8 |
| 0169 | reviewed, no rule here: a preview build is a normal release the updater finds at `releases/latest`; restated in ST-129 and ST-130 |
| 0171 | reviewed, no rule here: the desktop application's Start window, New Space, reopening and Recent; restated in ST-131 and UI-111 |
| 0172 | reviewed, no rule here: the shell's own pages are a second build of the browser application; restated in ST-131 |
| Code since PR 503: PRs 513, 516, 522 and 526 (the install script, the preview builds and the updater), 517 and 524 (the desktop shell's windows and menus, and the asset client sending a picked file's bytes from memory, already in ST-121's evidence), 527 (the Start window, its page, and `@project/ui`'s `Item`, an icon and `Button`'s `link` variant), 525 (the CRAP gate), and 514, 523 and 515 (documentation) | no behaviour this doc states |

## Refresh to `343a66c` (25 November 2026)

The snapshot marker moved from `3f6aa29` to `343a66c` and to accepted ADRs through 0174: [Shift at Resize start keeps the Resource’s proportions](../../adr/0173-shift-at-resize-start-keeps-the-resources-proportions.md) (0173) and [sqlx is the only migrator once PostgreSQL moves to Rust](../../adr/0174-sqlx-is-the-only-migrator-once-postgresql-moves-to-rust.md), which also carried 0173 at that commit and was renumbered 0174 on 25 November 2026, called here 0173 (Shift at Resize start) and 0174 (sqlx); no ADR 0170 is on main. Each ADR accepted or amended above the old marker was read for rules this doc owns, and each change main merged since `3f6aa29` (PRs 508, 509, 518 and 519) was read for behaviour this doc states.

| Source | Disposition |
|---|---|
| 0173 (Shift at Resize start): the ratio comes from the current Map's stored rect for one gesture, and no proportion is stored | → RD-2, where main's PR 509 restated it (no drawing constraint); the gesture → UI-67 |
| 0173 (Shift at Resize start): the preview changes only the subject | → RD-57 (amended: a proportional Resize previews the same way, held by `app/e2e/aspect-ratio-resizing.spec.ts`) |
| 0174 (sqlx) | reviewed, no rule here: `sqlx` is the only migrator once PostgreSQL moves to Rust, and the Prisma Next migration packages go; restated in ST-125 and ST-126 |
| 0122, 0155 and 0165, amended status blocks | reviewed, no rule here: each gained only a `Refined by` entry, 0122's for 0173 (Shift at Resize start) and 0155's and 0165's for 0174 (sqlx); no decision changed |
| Code since `3f6aa29`: PRs 508 and 509 (proportional Resize: `react-flow-adapter/src/proportional-resize.ts`, `ResourceNode.tsx`, their tests and `app/e2e/aspect-ratio-resizing.spec.ts`), 518 (triage of rust-host 15 and 16, 0174 (sqlx) and the mise ticket) and 519 (the SQLite restart proof starting its hosts by command: `test/support/restart-proof-host.ts`, `test/e2e/sqlite-persistence.spec.ts`, `conformance/http/host-process.ts`) | 508 and 509 → RD-2, RD-57 and UI-67; 518 and 519: no behaviour this doc states |

## Independent rerun at `343a66c` (25 November 2026)

An independent rerun of the snapshot refresh rechecked this topic against main `343a66c` (main had not moved) and both ADRs numbered 0173 at that commit. The marker is unchanged: no rule changed meaning.

| Source | Disposition |
|---|---|
| This doc's "Terms not yet in `CONTEXT.md`" working definitions | moved to `CONTEXT.md` as glossary entries (Canvas, Anchor, Handle, Rect, Host, Outline, Camera command; Plugin points to Resource plugin, Drawn Map to its existing entry); the doc's Terms line now points to them, and `check-glossary.py` holds every term it names to an entry. Some definitions were shortened as they moved; each clause left out is stated by a rule (a Camera command's React Flow calls: the code note under Terms). Where two docs defined a term differently, the entry states both docs' meaning |

## Refresh to `a4741d2` (2 January 2027)

The snapshot moved from `343a66c` to `a4741d2` and to every ADR accepted there through 0205. Since ADR 0175 the lock records coverage, so this refresh worked from the pending list of `python3 scripts/adr_snapshot.py check`. Each pending accepted ADR was read for rules this doc owns.

| Source | Disposition |
|---|---|
| 0107 a picture is drawn through `<img>`, where an SVG runs no script and fetches nothing | → RD-4. Storing and serving SVG → SR-63 and ST-76 |
| 0138 | reviewed, no rule here: a shortcut is a key bound to a named command; owned by UI |
| 0163 | reviewed, no rule here: proposed at the last refresh and accepted on 23 December 2026; a close waits ten seconds for the last write, then asks; owned by Storage (ST-122) |
| 0176 | reviewed, no rule here: four answers the Rust SQLite repository keeps; owned by Storage (ST-7, ST-20, ST-127) |
| 0177 and 0183 | reviewed, no rule here: the Rust PostgreSQL store's locks, isolation levels, failures and connection settings; owned by Storage |
| 0178 Opening changes no size and moves no Resource | → RD-3 (already there) |
| 0178 the Edit size, the size hint as its default, the cap at the visible canvas, the keep-in-view pan and the displacement while an editor is drawn | not restated: retired by 0192. A stored Edit size is not drawn → RD-87 |
| 0179 and 0185 | reviewed, no rule here: the Rust, Node and pnpm pins; owned by Storage and the contributor docs |
| 0180 | reviewed, no rule here: a Resource id is written in lower case; owned by Space and Resources and Storage |
| 0181 | reviewed, no rule here: a Space window on a SQLite file or a PostgreSQL database; owned by Storage (ST-121, ST-122, ST-131) and UI |
| 0186 and 0187 | reviewed, no rule here: what the desktop installer replaces, and which build it selects; owned by Storage |
| 0188 and 0189 | reviewed, no rule here: a new Space's folder name, and what Recent and quit record; owned by Storage (ST-131) and UI (UI-111) |
| 0190 | reviewed, no rule here: an asset's file name carries a slug; a reference in Map content counts, but Map content is unchanged; owned by Storage (ST-31, ST-34) |
| 0191 a Mermaid diagram is scaled to fit its room on every Resize, in a Reference too, and to the width where the room has no height | → RD-90 (new). RD-5 names it as the exception to clipping, and its Markdown clause gains the test that holds it |
| 0191 a new Mermaid Resource is created Open | sent → MG-91 |
| 0191 Save leaves a Mermaid Resource Open | not restated: withdrawn by 0205 |
| 0192 a source edit is drawn outside the Resource, which stays as the Map stores it; the Edit size is retired | → RD-87, RD-57 |
| 0192 the Editor Drawer floats over the canvas and takes no layout space | not restated: replaced by 0198 |
| 0193 a parked edit leaves its Resource drawn as the Map stores it | → RD-87. Tabs, the Claim and Escape sent → ED, UI |
| 0194 and 0200 | reviewed, no rule here: the directory MCP server's contract, and the test suites' host-process package; owned by Storage |
| 0195 an Open Reference Resource can return to its Target’s open source edit | → RD-11 points to UI-55, which owns the command |
| 0196 | reviewed, no rule here: a plugin marks the Claim it takes for a source edit, and the mark asks for no drawing; owned by Editing (ED-83) |
| 0197 an authored border is drawn as stored through every state, the defaults drawn with none, and no choice moves the geometry | → RD-88 (new), RD-82. What the entry stores → MG-89, MG-90 |
| 0197 selection draws a solid ring at full opacity outside the Shape, apart from the resize frame, replacing 0139’s repeat of the border | → RD-89 (new), RD-18, RD-82. The ring’s thickness → removed (drafting rule 6) |
| 0198 the reveal: 24px beside the Editor Pane or above a stacked one, clear of the Command Dock, and no pan when the pane takes the whole width | → RD-87 (amended: the stacked margin was missing) |
| 0198 dragging the divider leaves the camera alone, and closing the pane keeps it | → RD-65, RD-87 (amended) |
| 0198 the split, its sizes and side, and the Dock in the Map’s share | sent → UI (UI-113) |
| 0199 | reviewed, no rule here: independent Map authoring beside open source edits; what is drawn is unchanged; owned by Editing and UI, and MG-19 for Remove from Map |
| 0202 | reviewed, no rule here: `infinity-cube` is the one command and the one server; owned by Storage |
| 0203 | reviewed, no rule here: which systems validate the desktop application; owned by UI (UI-110) |
| 0204 | reviewed, no rule here: intake refuses NUL in JSON strings; owned by Storage |
| 0205 an Open Resource draws its saved content and never the draft, and Opens or Closes as the author sets it during the edit | → RD-87 (source added). Save never Opens → MG-27 |
| 0064, 0070, 0084, 0095, 0114, 0118, 0122, 0124, 0139, 0142, 0149, 0155, 0156, 0157, 0158, 0160, 0162, 0169, 0171 and 0174, amended status blocks | reviewed, no rule here: each gained only `Refined by` links. Rules that restate 0139, 0149 and 0158 changed through 0197, 0191 and 0205 above |
| Code since `343a66c`: renamed tests | RD-82, RD-87 name the tests as they are now; RD-24 and RD-25 name theirs without a link inside the title |
| 0182 a plugin chooses the size it suggests for its editor | not restated: superseded by 0192 |
| 0184 and 0201 (proposed) | dropped: proposed (drafting rule 3) |
