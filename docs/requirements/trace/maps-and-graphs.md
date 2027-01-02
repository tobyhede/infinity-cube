# Trace: Maps and Graphs

For audit only. Every source rule appears exactly once in §1 or §2, with one of four dispositions:
- **→ MG-n**: kept.
- **folded → MG-n**: the source restates or implies a kept rule.
- **dropped**: with the reason.
- **sent → DOC**: it belongs to another doc.

§3 groups the sends by receiving doc, so each doc can check them off. §4 holds code notes. §6 traces the sources added or changed on main after the baseline (`797b2908`), which the doc was brought up to on 13 November 2026; where §1 or §2 lands a baseline rule on a rule since rewritten, §6 says what the rule now holds.

Abbreviations:
- "R" and "A" are ids in the old contract `docs/agents/maps-and-graphs.md` at `797b2908`.
- "rN" is the Nth rule of an ADR as numbered in the rewrite's mapping tables (`map-*.md`). Those tables were never committed, so a number cannot be looked up, and the numbers do not follow the order of the ADR's text (0028's r1, "activation is not an Edit", is the second rule its text states). Resolve a row by its description, which names the claim, and find that claim in the ADR in `docs/adr/` or `docs/adr/superseded/`.
- "DEC n" is ruling n in `../DECISIONS.md`. A ruling that changes what an accepted ADR decides is recorded as an ADR (DEC 1, C1 and C2 as ADR 0146; C3 as 0147; Navigation C2 as 0148; Rendering C1 as 0149; Space and Resources C1 as 0150; UI C2 as 0153; UI C3 as 0151; UI C4 as 0154; Storage S2 as 0152), and that ADR is what binds; `../DECISIONS.md`, "Rulings recorded as ADRs", lists them. A row below that says a rule was "struck" or "overruled" by a ruling means the ADR that records the ruling refines the source ADR.
- Docs: SR is space-and-resources.md, ED editing.md, ST storage.md, RD rendering.md, UI ui.md, NV navigation.md, GL `CONTEXT.md`, PROC is process docs (AGENTS.md, workflow.md, anti-slop.md).

The rule ids in `../maps-and-graphs.md` are append-only from this version on.

## 1. Old contract

| Source | Disposition |
|---|---|
| R1 naming (Map is data; "Layout" only in `LayoutStrategy*`) | data/behaviour split → MG-68. Naming sent → GL, PROC (AGENTS.md conventions) |
| R2 only positioned at render | → MG-68 |
| R3 automatic strategies non-addressable; grid kept for the seam | → MG-69. "Non-addressable" dropped: it fenced off a view design that no longer exists. "A change that works for one strategy has leaked" folded → MG-69's Why |
| R4 contract carries positions only, no ports or sections | → MG-70. The negatives are dropped: they fenced off an engine no package has |
| R5 no arranged-result type | folded → MG-70 ("returns one") |
| R6 Auto-arrange | → MG-71. Its implementation note is in §4 |
| R7 never honour a drop point | folded → MG-71 |
| R8 Map is the only canvas context; URL | canvas half → MG-6. URL and obsolete identities sent → NV, ST |
| R9 durable `defaultMap` | → MG-7 |
| R10 canvas Edits write `defaultMap`/`activeGraph`; drawn Edits do not | → MG-79, MG-80. "Choosing a Map writes nothing" sent → NV. Tail ("remembering the last Map viewed would be a new decision") dropped: guidance |
| R11 Add Map | → MG-9 |
| R12 last Map | → MG-13. "Not offered" sent → UI |
| R13 relocation on deletion | → MG-15, MG-55 |
| R14 new Space complete | sent → SR (MG-72 removed: creating a Space is SR's) |
| R15 mapless stored Space valid | → MG-73 |
| R16 first working read initializes | → MG-74. Mounted host sent → ST |
| R17 Maps but no default | → MG-76 |
| R18 which reads initialize; one boundary per context | trigger list → MG-75. "One boundary per context" sent → ST (conflict S1) |
| R19 conflict handling | → MG-77 |
| R20 newness never inferred | → MG-78 |
| R21 Import does not rewrite sources | sent → ST |
| R22 Map owns ordered Graphs; not shared | → MG-34 |
| R23 Edges closed over the Map | → MG-58 |
| R24 Graph id unique in Space | → MG-35 |
| R25 order authored; reorder not built | → MG-38, MG-39 |
| R26 Add Graph | → MG-41 |
| R27 last Graph; deleting the Active Graph | → MG-53 ("not offered" sent → UI). Survivor clause replaced by DEC 2 → MG-54 |
| R28 Map may name its opening Graph; fallback a read; intake rejects dangling | → MG-44 |
| R29 activation is navigation; one concept; emphasis | "One Active Graph, selected = active, never a side effect" → MG-43. "Not an Edit; durable at the next Edit" struck by DEC 1 → MG-45. "Every Graph still drawn" and receding sent → RD |
| R30 empty Graph cannot present | "An empty Graph is valid and may be active" → MG-40. The presentation gate and the control sent → NV (NV-52, built, source 0015 r2) |
| R31 membership = position keys | → MG-3 |
| R32 placement per Map | → MG-5 |
| R33 Add to Map: initial position, Closed, no Edges | → MG-16 |
| R34 Remove from Map | → MG-19 |
| R35 removal moves nobody | folded → MG-26 |
| R36 Delete from Space cascades | → MG-20 |
| R37 size and Open optional, independent | → MG-22, MG-27. "Every reader resolves through `resourceOpen`/`resourceSize`" is in §4 |
| R38 only Resize changes size; Open changes only `open` | → MG-23, MG-27. "Edit on a Closed Resource Opens it first" sent → UI |
| R39 only content kinds Open | → MG-28 |
| R40 Closed Size floor; only Resize displaces; drop exact | → MG-22, MG-26, MG-21. "No `move` draft" sent → ED. Resize preview sent → RD. `Placement.drawn`/`authoredPoint` in §4 |
| R41 one-axis rule | → MG-24 |
| R42 memoryless | → MG-25 |
| R43 one Resize, many Resources | folded → MG-26 |
| R44 resize control | "any kind, Open or Closed" → MG-23. The control, its border and "no keyboard resize" sent → UI |
| Undo note | sent → ED (DEC 5) |
| R45 Shape on the entry | → MG-29 |
| R46 Ur only | → MG-30 |
| R47 optional, default rectangle; writes | → MG-29, MG-31. Resolver note in §4 |
| R48 Shape changes no rect; Title layout; ring | rect half → MG-32. Drawing sent → RD |
| R49 drawn at every size; toolbar at every size; presented rectangle | sent → RD (drawing), UI (toolbar), NV (presented) |
| R50 embedded Map draws Shapes | sent → RD |
| "Treatment without an ADR" line | presentation gate sent → NV. Closed arrival → MG-16. `defaultMap` on Map deletion → MG-14 (ruling C4.2) |
| A1 no Arrangement type | folded → MG-70 |
| A2 prefixed names | sent → GL |
| A3 automatic strategy at render | folded → MG-68 |
| A4 Computed Views dormant | dropped: a fence against a design that no longer exists |
| A5 every import must author a Map | folded → MG-73 |
| A6 read-only first open | folded → MG-74 |
| A7, A8 newness inferred or marked | folded → MG-78 |
| A9 placing a mapless Space's Resources | folded → MG-74 |
| A10 shared Graphs | folded → MG-34 |
| A11 Map-scoped Graph ids | folded → MG-35 |
| A12 seeded optimiser | folded → MG-71 |
| A13 render-time displacement | folded → MG-21, MG-26 |
| A14 recording pushes | folded → MG-25 |
| A15, A16 other axis rules | folded → MG-24 |
| A17 Open changing size | folded → MG-23 |
| A18 activation as an Edit | struck by DEC 1 (MG-45) |
| A19 Shape on the Resource | folded → MG-5 |
| A20 Shape fixed by kind | folded → MG-30 |
| A21 Shape changing the Closed Size | folded → MG-32 |
| A22 open Shape set | folded → MG-29 |
| A23 required Shape | folded → MG-31 |
| A24 kind floors, first-Open sizes | folded → MG-22 (positive "one floor"). The first-Open-size negative is dropped as a fence against a design that no longer exists |
| A25 Ur that Opens | folded → MG-28 |
| A26 magnetic Close | folded → MG-23 |

## 2. ADR rules from the mapping tables (MG-targeted)

| Source | Disposition |
|---|---|
| 0002 r1 Map distinct from its drawing | folded → MG-68 |
| 0002 r2 arranging/rendering seam | folded → MG-69 |
| 0003 r1–2 Graphs independent; no global order | → MG-36 |
| 0003 r3 drawing conflicting Graphs | sent → RD |
| 0004 r1 Edges reference Resources by id; no placement layer | folded → MG-5 |
| 0004 r2 one position per Map; reuse via Reference | → MG-5 |
| 0004 r3 revisit, never unrolled | folded → MG-36 |
| 0004 r4 never add a placement array | folded → MG-5 |
| 0005 r1 no arranged-result type | folded → MG-70 |
| 0005 r2 "arrangement" not a domain term | sent → GL |
| 0007 r1 Graphs only structure; no Edge kinds | → MG-37. Kept as a fence: the association feature is still plausible (0007 r2) |
| 0007 r2 association gets its own name | sent → GL |
| 0014 r1 Map data, strategy behaviour | → MG-68 |
| 0014 r2–3 naming | sent → GL, PROC |
| 0015 r1 mapless stored Space valid | folded → MG-73 |
| 0015 r2 cannot present; Present disabled | sent → NV (see R30) |
| 0018 r1 new Space is one Resource on a starting Map | sent → SR |
| 0018 r2 reads as centred | sent → RD (stored at the origin: sent → SR with R14) |
| 0018 r3 empty repository starts from a new Space named Meta | sent → ST |
| 0028 r1 activation not an Edit | struck by DEC 1 |
| 0028 r2 fallback is a read | → MG-44 |
| 0028 r3 Edit writes resolved `activeGraph` | folded → MG-79 |
| 0028 r4 Add Graph activates | folded → MG-41 |
| 0028 r5 not durable until a later Edit | struck by DEC 1 |
| 0032 r1 set of directed Edges; cycles, self-Edges | → MG-36 |
| 0032 r2 never reject for presentation | folded → MG-36 |
| 0032 r3 presenting owns cycle traversal | sent → NV |
| 0032 r4 duplicate refused at intake; live draw a no-op | intake → MG-60. Live draw no-op struck by ruling C3; MG-61 states the refusal |
| 0032 r5 same pair in two Graphs is two Edges | folded → MG-57 |
| 0032 r6 a Reference is not needed to return | folded → MG-36 |
| 0013s r1 positions authored; no seeded optimiser | folded → MG-71 |
| 0013s r2 opening pointer records intent | folded → MG-7 |
| 0013s r3 no edit mode | sent → ED |
| 0023s r1–3 Edges not steps; need not be connected; presentation does not constrain | folded → MG-36 |
| 0026s r1 one Active Graph; selected = active | → MG-43 |
| 0026s r2 never a side effect | folded → MG-43 |
| 0026s r3 fallback first; must name own Graph | folded → MG-44 |
| 0031s r1 choosing a Map is navigation | sent → NV |
| 0031s r2 `Map N` | → MG-10 |
| 0030 Map ("Layout") ids unique within the Space document | → MG-2 |
| 0101, 0109 the app mints `Map N` and `Graph N` (`titles.ts`) | → MG-10, MG-42. Numbering details: code only (drafting rule 5, ruling C6) |
| 0033 Edge joins the Active Graph; modifier drop makes a Resource and the Edge in one Edit | → MG-62, MG-63 |
| 0033 side not stored; Edge stores `{from,to}` | folded → MG-57 |
| 0033 handles, preview, self-drag, target selected, cancel; the Connect list | sent → RD, UI |
| 0038 r1 one point type | dropped from MG: a type rule. The code inlines `x`/`y` in `LayoutStrategyResource` (§4). Sent → PROC |
| 0038 r2 constrain at intake or split types deliberately | sent → PROC |
| 0040 r1 Space owns Resources and Maps | Maps → MG-1. Resources sent → SR |
| 0040 r2 Map owns members, positions, Graphs | folded → MG-1 |
| 0040 r3 Graph in one Map; endpoints are members | → MG-34, MG-58 |
| 0040 r4 membership = position | → MG-3 |
| 0040 r5 Add to Map | → MG-16 |
| 0040 r6 Remove from Map | → MG-19 |
| 0040 r7 not shared or filtered | folded → MG-34 |
| 0040 r8 `activeGraph` optional, first fallback | → MG-44 |
| 0040 r9 last Graph; first survivor | → MG-53. Survivor replaced by DEC 2 → MG-54 |
| 0040 r10 dangling `activeGraph` rejected | folded → MG-44 |
| 0040 r11 Delete cascades | → MG-20 |
| 0040 r12 Map created with empty Active Graph | folded → MG-9 |
| 0040 r13 Add Graph | → MG-41 |
| 0040 r14 order authored; reorder separate | → MG-38, MG-39 |
| 0040 r15 intake closure | folded → MG-4, MG-58 |
| 0040 r16 duplicated narratives are two Graphs | folded → MG-34 |
| 0041 r2 Graph may be empty, cyclic… | folded → MG-36 |
| 0041 r10 connection authors an Edge in the Active Graph | folded → MG-62. Activation half struck by DEC 1 |
| 0041 r1, r3–9 | sent → GL (r1, r8–9), NV (r3–4), ST (r5–7) |
| 0064 r2 Open/Closed per entry, an Edit | → MG-27 |
| 0068 r7 Space with no Graph | dropped: lapsed (every Map has a Graph) |
| 0068 r8 UI-created Space contents | sent → SR |
| 0068 r20 removing a Space Resource removes its Edges | folded → MG-19 |
| 0068 refuse deleting a selected Map/Graph | dropped: dead under drafting rule 1 (0091 and the code relocate) |
| 0079 Map is the only canvas context | → MG-6 |
| 0079 "a later Edit in that Map may record it as default" | folded → MG-79 (narrowed to "an Edit that writes the canvas Map"; Rename Space writes no Map) |
| 0079 Space Resource selects Map and Graph | sent → SR |
| 0079 `defaultMap` | folded → MG-7 |
| 0079 obsolete identities invalid | sent → ST, NV |
| 0079 strategies distinct; automatic non-addressable | folded → MG-68, MG-69 |
| 0079 only the selected Map's Graphs | folded → MG-6 |
| 0079 first working read initializes | folded → MG-74 |
| 0079 Maps but no default | folded → MG-76 |
| 0079 listing, import, export, reference checks never initialize | → MG-75 |
| 0079 Import never rewrites sources | sent → ST |
| 0079 commits before working; conflict handling | folded → MG-77 |
| 0079 Space Resource Edits need an initialized target | sent → SR |
| 0079 Add Map | folded → MG-9 |
| 0079 last Map | folded → MG-13 |
| 0079 choosing a Map is navigation | sent → NV |
| 0080 constructors create complete | sent → SR |
| 0080 mapless repaired; Resources stay out | folded → MG-74 |
| 0080 Maps but no default | folded → MG-76 |
| 0080 one server-side boundary; which reads repair | reads → MG-75. Boundary sent → ST (S1) |
| 0080 ordinary optimistic commit | folded → MG-77 |
| 0080 never infer newness; no marker | → MG-78 |
| 0083 Space, Map, Graph titles single-line | Map and Graph → MG-8 (bug). Space sent → SR |
| 0084 displacement by the causing Edit | → MG-26 |
| 0084 drawn = stored between Edits | folded → MG-21 |
| 0084 drag authors drop exactly; no `move` draft; dragged Resource displaces nobody | → MG-21, folded → MG-26. "No `move` draft" sent → ED |
| 0084 resize preview only its own rect | sent → RD |
| 0084 `Placement.drawn`/`authoredPoint` must not return | §4 code note |
| 0084 memoryless | folded → MG-25 |
| 0084 application-written positions are authored | folded → MG-17, MG-71 |
| 0084 one Edit many Resources; reversing reverses all | folded → MG-26. Reversal sent → ED |
| 0086 only positioned at render | folded → MG-68 |
| 0086 Auto-arrange is an Edit | folded → MG-71 |
| 0086 positions only | folded → MG-70 |
| 0086 grid kept | folded → MG-69 |
| 0086 elkjs only attached to an Edit; lint ban | folded → MG-71. Lint in §4 |
| 0086 never seed for a drop point | folded → MG-71 |
| 0086 handle rules | sent → RD |
| 0090 duplicate Edge ineligible | → MG-61 (ruling C3) |
| 0091 relocate on Map/Graph deletion | → MG-15, MG-55. Map successor → MG-14 (ruling C4.2). "Resulting surviving Graph" → MG-56 (bug, with DEC 2). Atomic commit sent → ED |
| 0093 one axis, x first, touching clear, memoryless | folded → MG-24, MG-25 |
| 0104 optional one-line Title, never minted, refusals, trim, clear, unchanged | → MG-64 |
| 0104 identity `(from,to)`; duplicate with another Title; find by endpoints | folded → MG-57, MG-60 |
| 0104 `titleHidden` rules; visibility per Edge | → MG-65 |
| 0104 no per-Edge appearance | → MG-66. Kept as a live fence against per-Edge styling |
| 0104 no reconnect; redrawn Edge untitled and appended | → MG-67 |
| 0104 Edge schema strict | sent → ST (strictness). The pointer is in the doc under "Data model" |
| 0104 render id; Edit names; Title not Label; toolbar | sent → RD, code, GL, UI |
| 0104 line 15 drawing an existing Edge changes nothing | struck by ruling C3 (MG-61) |
| 0105 one head shape; set; no none/tail/override | → MG-50. Negatives kept as live fences (0105 leaves them open as future proposals) |
| 0105 optional, absent `arrow`; creation writes `arrow` | folded → MG-50 |
| 0105 choosing current unchanged | → MG-51 |
| 0105 markers, legend, connection preview, menu, vocabulary | sent → RD, UI, GL |
| 0108 Graph id unique in Space; ids repeat across Spaces | → MG-35 |
| 0112 a drawn Map offers every command the canvas Map does | sent → SR |
| 0112 an Edge joins Resources in one Space; refused across drawings | → MG-59. "Refused with wording" sent → UI (UI-77, built; `conflicts/ui.md` C1 closed with no ruling, 12 November 2026) |
| 0112 occurrences, policy, composition lifetime, notices, Undo per occurrence | sent → SR, NV, ED |
| 0116 canvas Edit writes `defaultMap`/`activeGraph` | → MG-79 |
| 0116 drawn Edit leaves them | → MG-80 |
| 0116 Add Graph exception | folded → MG-41, MG-80 |
| 0116 choosing or viewing records nothing | sent → NV |
| 0116 cost note | dropped: describes a cost, not a behaviour |
| 0121 Shape set on the entry; optional; Ur only; writes; changes no rect | → MG-29, MG-30, MG-31, MG-32 |
| 0121 Title layout, glyph, ring, embedded Shapes, presented rectangle, rail | sent → RD, NV, UI |
| 0122 entry fields; size default; no size written on a Resource's behalf | → MG-22 |
| 0122 only Resize changes size; any kind | → MG-23 |
| 0122 one floor | folded → MG-22, MG-82 (a request below the floor is a defect; the control clamp is sent → UI) |
| 0122 `open` default; Open/Close change only drawing | folded → MG-27 |
| 0122 Ur refused | folded → MG-28 |
| 0122 Resize displaces on one axis; nothing else displaces | folded → MG-24, MG-26 |
| 0122 resize control | sent → UI |
| 0122 strict entry; `openSize` refused | sent → ST (strictness) |
| 0129 Presentation Notes Graph | sent → NV |
| 0135 in a Graph = endpoint | → MG-33 |
| 0135 colour and receding | sent → RD |
| DEC 1 switching is an Edit | → MG-45 (bug) |
| Checkpoint 2 ruling C1 | → MG-46 (bug) |
| Checkpoint 2 ruling C2 | → MG-47 (built) |
| Checkpoint 2 ruling C3 | → MG-61 (built) |
| Checkpoint 2 ruling C4.1 | → MG-81 (bug) |
| Checkpoint 2 ruling C4.2 | → MG-14 (bug in the embedded case) |
| Checkpoint 2 ruling C4.3 | → MG-11 (bug) |
| Checkpoint 2 ruling C6 | → MG-10, MG-18, MG-42, MG-48 (built, code only); MG-49 (bug) |
| Checkpoint 2 ruling C7 | → MG-83 (bug), MG-84 (switching to the saved Active Graph is unchanged; bug while MG-45 is unbuilt) |
| Checkpoint 2 ruling C4.3 with the cross-doc audit B1 | MG-11 restated as a drawn Edit of the target that asks guard 1 against nothing, then repoints the Space Resource. MG-9 points to it. ED-20 is to be reworded to match (ED's doc) |
| Checkpoint 2 ruling S1 | sent → ST |
| Checkpoint 2 principle (a canvas Edit records where the author works; nothing else does) | → the opening-writes table under MG-79–MG-83 |
| DEC 2 Delete Graph survivor | → MG-54 (bug), MG-56 (bug, with 0091) |
| DEC 6 Auto-arrange, reorder kept; cross-Space Edges open | → MG-71, MG-39; Open questions |
| **Code only** (drafting rule 5: code plus a test, no contrary source) | MG-10 and MG-42 numbering details, MG-18, MG-48, MG-85 (Add Graph from an Open Space Resource repoints the Space Resource). MG-82's control clamp (tested: `canvas-resource-decoration.test.ts`) |
| `CONTEXT.md` "Completion outcome": a drag returned to its start is unchanged | → MG-83 (ruling C7) |

## 3. Sent to other docs

**space-and-resources.md (SR):**
- R14, 0018 r1, 0068 r8, 0080: a new Space is created complete, holding `Resource 1` Closed at the origin of a starting Map titled `Map 1`, by every creating path (MG-72 removed). Evidence: `graph/test/new-space.test.ts`.
- MG-15, MG-55, MG-56 cross-refer for Space Resource selection.
- 0040 r1 (the Space owns Resources).
- 0079 (a Space Resource selects a Map and Graph; its Edits need an initialized target).
- 0112 (a drawn Map offers every canvas command; occurrences; policy; a drawn Map never contains its own Map; drops on inert Maps refused).
- 0083 (a Space title is single-line).
- Content shown twice is a Reference Resource (cross-ref from MG-5).

**editing.md (ED):**
- 0013s "no edit mode".
- R40 and 0084 "no `move` draft".
- 0084 "reversing an Edit reverses all of it".
- Old contract Undo note (DEC 5).
- 0091 atomic multi-Space commit.
- 0112 Undo/Redo per occurrence.

**storage.md (ST):**
- R16 mounted in-page host.
- R18 and 0080 "one boundary" (conflict S1).
- R21 and 0079 "Import never rewrites sources".
- 0018 r3 (an empty repository starts from Meta).
- 0041 r5–7 (document spelling, minting, no compatibility parser).
- 0079 obsolete identities are invalid input.
- **Strictness:** the Map, the Map entry (0122, "`openSize` refused") and the Edge (0104) reject unknown keys at intake. The MG doc keeps a one-line pointer under "Data model".

**rendering.md (RD):**
- R29 and 0028 "activation is emphasis; every Graph still drawn"; 0135 colour and receding.
- R48–R50, 0121 drawing (Title layout, no glyph, ring, Shapes at every size, embedded Shapes).
- 0003 r3.
- 0018 r2 opening fit.
- 0084 resize preview.
- 0086 handle rules.
- 0033 gesture and preview.
- 0105 markers and legend.
- 0104 render id.

**ui.md (UI):**
- R12, R27: Delete Map and Delete Graph are not offered for the last Map or Graph.
- MG-82: the resize control stops at the Closed Size (`canvas-resource-decoration.ts` `minWidth`).
- 0033 Connect list (new Resource beside the source).
- R38 "Edit on a Closed Resource Opens it first".
- R44 resize control, its border on non-rectangle Shapes, no keyboard resize.
- R49 Shape choice on the toolbar at every size.
- The connection modifier key (MG-63).
- 0105 and 0121 menus.
- 0104 Edge toolbar.
- 0112 wording for a refused cross-drawing connection: received as UI-77 (built). MG-59 points there.
- 0033 target selected after a connection.

**navigation.md (NV):**
- R30, 0015 r2: an empty Graph cannot be presented, and Present is offered disabled. Received as NV-52 (built; source 0015 r2; tested).
- MG-43: the Active Graph also changes by choosing a Map, following a product URL, and presenting.
- R8 URL.
- R10, 0031s, 0079 and 0116 "choosing or viewing a Map writes nothing".
- R30 and 0015 r2 Present control.
- R49 and 0121 "a presented Resource is the rectangle".
- 0032 r3 cycle traversal.
- 0041 r3–4 Traversal history.
- 0129 Presentation Notes.

**CONTEXT.md (GL):**
- **Needed change (ruling C3):** "Edge" says an exact Edge drawn again "changes nothing", and "Edit" lists "drawing an Edge the Graph already holds" among attempts that produce no Edit as if it were silent. Both must say that drawing an Edge the Graph already holds is refused (`edge-already-exists`) and produces no Edit.
- **Needed change (ruling C7):** "Completion outcome" already says a drag returned to where it began is unchanged. Keep it; it now matches MG-83.
- R1, A2, 0014 r2–3, 0005 r2, 0007 r2, 0041 r1, r8–9, 0104 "Title not Label", 0105 vocabulary.

**PROC:**
- R1 and 0014 naming conventions in AGENTS.md.
- 0038 r1–2 point-type guidance.

## 4. Code notes (not requirements)

- **Auto-arrange (MG-71)** is to live in `graph`. Building it moves the render-time engine ban in `eslint.config.js` (the `elkjs` paths and patterns) rather than obeying it.
- **Resolvers.** Every reader resolves an entry's size through `resourceSize`, its Map content through `resolvedMapContent` (the plugin's declared default where it stores none), and a Graph's head shape through `graphHeadShape` (`@project/core`). `resourceOpen` and `resourceShape` are retired with the entry's `open` and `shape` keys.
- **Size hints (MG-88, removed).** No code carries a size hint on a Map content commit: `MapCommit` (`resource-api/src/view/index.tsx`) takes the Map content alone, and `changeMapContent` in `graph/src/snapshot-edits.ts` writes no size.
- **`Placement.drawn` and `Placement.authoredPoint`** must not return (0084). MG-21 states the behaviour.
- **One point type (0038).** The code has `MapPosition`, while `LayoutStrategyResource` declares its own `x?`/`y?`. Whether that breaks 0038 is a PROC question.
- **Map `kind`.** Every Map stores `kind: 'positioned'`, the only kind (`core/src/schema.ts` `mapSchema`). This is a format matter for ST.

## 5. Items received from other docs

| From | Item | Landed |
|---|---|---|
| ED trace (CAS per-action rows) | check order for Map-entry, connection, Graph and Map Edits | MG operations index, column "Checks, in order" |
| ED trace | `renamed-map`'s `map-not-found` is an action check, not the guard | operations index, Rename Map row |
| ED trace | an Edge Title Edit checks for a line break before it trims | MG-64 and the Title Edge row |
| ED trace (EP 26, 28, 37, 50; CAS deletion rows) | Graphs as the only structure, cycles, framing on deletion, Resize, unchanged when no successor | already held: MG-37, MG-36, MG-61, MG-15, MG-55, MG-22–MG-26, MG-82, MG-13, MG-53 |
| Cross-doc audit N1 | Switch Graph's unchanged case | MG-84 |
| Cross-doc audit N2 | Add Graph from an Open Space Resource repoints the selection | MG-85 |
| Cross-doc audit N3 | the first working read is a commit, not an Edit | MG-74 wording; operations index |
| Cross-doc audit N8 | MG-22's *Why* asserted "content adapts" | now points to RD-5 (clipped, by ruling Rendering C1) |
| Cross-doc audit, duplicates | MG-47 against SR-46; MG-82 against UI-68 | MG-47 now points to SR-46; MG-82 keeps only the domain half and points to UI-68 |
| Cross-doc audit B4 | MG-61's *Why* named a ui.md sentence that the drag path never shows | narrowed: the reason shows on the Connect list (UI-72); a drag marks the target ineligible |
| Cross-doc audit N7 | RD rules on "no Active Graph" against MG-34/43/44 | not changed here: every Map has a Graph and resolves one Active Graph; RD owns the fix |

## 6. Sources added or changed on main

The ADRs below are in `docs/adr/` and bind; this section records where the snapshot restates them. "R′" and "A′" are rows of main's old contract (`docs/agents/maps-and-graphs.md`) as main left it, at `d14ff974`; "CAS′" is main's `docs/agents/authoring-refusal-cascade.md` at `d14ff974`.

MG-88 has been removed since these rows were written (13 December 2026): nothing carries a size hint (ADRs 0178 and 0192). A row in this section or a later one that lands on MG-88 names the rule that held it then, and none of it holds now. Where a row lets an accepted hint change a size or displace, only a Resize now does (MG-26).

| Source | Disposition |
|---|---|
| 0142 the canvas owns the rect and what connects rects; the plugin owns every pixel inside its outline | rect half folded → MG-87 (a plugin never writes a position, a size or an Edge). Drawing sent → RD |
| 0142 Resource content and Map content, each parsed by a strict schema the plugin declares; a Map entry holds `x`, `y`, `size` and the plugin's Map content | → MG-86. Resource content sent → SR |
| 0142 a plugin always has a value: stored, its declared default, or its own value where there is no Map | → MG-86 |
| 0142 a commit writes only the plugin's own Resource, through Space Authoring, and settles once applied | → MG-87. Settling sent → ED (ED-81) |
| 0142 Open and Closed stop being the application's; Markdown, Space and Reference keep them in Map content; Image and Ur have none | → MG-27, MG-28 |
| 0142 an Ur Resource's Shape moves to its Map content; which kind may be Open or take a Shape is the plugin's schema's answer | → MG-29, MG-30 |
| 0142 every tracked file rolls forward | sent → ST |
| 0142 a Map content commit on an author's gesture may carry a size hint; the canvas floors, caps and displaces in one Edit, or ignores it; once per gesture | → MG-88. The floor folded → MG-22 |
| 0142 Open and expand is retired | dropped: superseded by the size hint (MG-88) |
| 0142 the plugin's declared outline, stroked by the canvas | sent → RD |
| 0142 Claims, exclusive work, failure boundary, surfaces, embeddings, creation, assets, the default plugin | sent → ED, RD, SR, ST, UI. The default plugin's Map content kept unread folded → MG-86 |
| 0142 rejected: Open/Closed or Shape in Resource content | folded → MG-5 (Map content differs per Map) |
| 0142 rejected: Open/Closed universal, each kind choosing what Closed draws | folded → MG-28 |
| 0142 rejected: a plugin never hints at a size; Open and expand kept as an application Edit | folded → MG-88 |
| superseded 0137 Open and expand Opens and sizes in one Edit | dropped: superseded by 0142 (MG-88). Its size rule (reading width 640, height at least 16:9, capped at the visible canvas) outlived it only in the size hint, and went with MG-88 |
| 0141 an agent authors a running aggregate through Space Authoring | dropped: proposed (drafting rule 3) |
| 0084, 0093, 0122 and others: "Refined by" lines naming 0137, 0142, 0143, 0144 | dropped: status lines, no rule |
| R′33 Add to Map arrives with no Map content and no Edges | → MG-16 |
| R′35 removal moves nobody; only a Resize or an accepted hint displaces | folded → MG-26 |
| R′37 size is the canvas's and Map content the plugin's; `resourceSize`; the plugin's default | → MG-22, MG-86. Resolver note in §4 |
| R′38 only the canvas changes a size, on a Resize or a hint; a plugin writes only its own Map content; no magnetic Close | → MG-87, MG-88, MG-23 |
| R′39 Open and Close belong to the plugins that keep them; each plugin's Open; the application opens nothing; strict entry refuses `open` and `shape` | → MG-27, MG-28, MG-86. "No Open key, the canvas binds no Enter, Space reads in Full View" sent → UI |
| R′40 one floor; only a Resize or an accepted hint displaces | → MG-22, MG-26 |
| R′45 the Shape is the Ur plugin's Map content | → MG-29 |
| R′46 only Ur; another kind's Shape refused by its plugin's schema | → MG-30 |
| R′47 optional, default rectangle, read by the Ur plugin | → MG-29, MG-31 |
| A′17 cost: unless the canvas applies a hint | folded → MG-88 |
| A′23 resolver now `resolvedMapContent` | §4 |
| A′24 a plugin's hint is not a kind floor | folded → MG-22 |
| A′27 Open/Closed or a Shape in Resource content | folded → MG-5 |
| A′28 Open/Closed universal | folded → MG-28 |
| A′29 Open and expand kept | folded → MG-88 |
| CAS′ exclusive work asked before anything else | sent → ED (ED-82). The operations index points to it |
| CAS′ `changed-map-content` row | → operations index, Change Map content row; MG-87 |
| CAS′ `opened-resource`, `closed-resource`, `changed-resource-shape` rows removed; `open-requires-content` and `shape-not-taken` retired | the Open, Close and Choose Shape rows of the operations index replaced by Change Map content; MG-27, MG-28, MG-30, MG-31 rewritten with `map-content-invalid` |
| Code only (drafting rule 5): a hint the cap narrows keeps its area up to the cap's height; a hint the canvas cannot cap is dropped | → MG-88 |
| 0159 Map content kept for a Resource id the Space repeats is judged by no plugin | → MG-86. The rest sent → SR (SR-6, SR-30), ST (ST-117) |

## 7. ADRs with one disposition throughout

Added 15 November 2026. These ADRs had no row in any trace. Each has one outcome throughout, so each takes one document-level row. A superseded ADR is history: its successor carries whatever survives, and the successor's rows are the ones to read.

| Source | Disposition |
|---|---|
| 0012 (superseded) a route does not revisit a card; return via an alias | historical: superseded by 0032 (cycles allowed), traced in §2 |
| 0017 (superseded) a Space with no Layout gets one when it opens | historical: superseded by 0025, which 0075 superseded, which 0079 superseded. 0079 (first open initializes a Map) is traced in §2 |
| 0022 (superseded) a Layout filters its routes and marks one active | historical: superseded by 0026, which 0040 superseded. 0026 and 0040 (a Map owns its Graphs) are traced in §2 |
| 0045 (superseded) a View takes Cards and Graphs and returns a Layout | historical: superseded by 0079; the layout strategy contract it described is MG's, from 0079 and 0086 |
| 0075 (superseded) computed Views are read-only and Create Layout converts | historical: superseded by 0079, which retired computed Views |

## Refresh to `a0f5066` (21 November 2026)

The snapshot marker moved from `9e9b094` to `a0f5066` and to accepted ADRs through 0166. Each ADR accepted above the old marker was read for rules this doc owns, and the product code merged since `9e9b094` was read for behaviour this doc states. ADR 0163 is proposed and is not incorporated (drafting rule 3).

| Source | Disposition |
|---|---|
| 0158 a Mermaid Resource keeps `{ open }` Map content; Opens with a size hint, or none where Mermaid has not drawn within the load wait | → MG-27, which states the Map content. The size hint and its load-wait exception went with MG-88 (§6) |
| 0157 | reviewed, no rule here: WebKit joins Chromium under the browser floor; restated in UI-110 |
| 0160 | reviewed, no rule here: JSON text holding a lone surrogate is refused at Import and at a commit; restated in Storage (ST-22, ST-77, ST-118, ST-119) |
| 0161 | reviewed, no rule here: hosts refuse a cross-site change with 403 `forbidden`; restated in ST-123 |
| 0162 | reviewed, no rule here: every host locks the directory it runs; restated in ST-124 |
| Code since `9e9b094`: intake refusals carry a location; a repeated Resource id's Map content is judged by no plugin (`graph/src/validate.ts`) | → MG-86, updated with ADR 0159 in the same change. Locations sent → ST (ST-117) |
| 0164 the word ADR 0164 retires names nothing: a person is shown a Space; the directory, its run, origin and lock are an Aggregate; what is presented is a presented Graph, one run through it a presentation | reviewed, no rule here: this doc used none of the retired word. The terms → GL (`CONTEXT.md`) |
| 0166 | reviewed, no rule here: a preview build makes no compatibility promise; restated in ST-36 |
| Code since `17aab57`: PR 504 (ADR 0164's rename sweep) and PR 511 (preview builds, `infinity-cube init`, the release workflow) | no behaviour this doc states |
| Maintainer ruling, 21 November 2026 (Editing C4, option (b)): a title holding a lone surrogate is refused where it is written | → SR-68 (**not built**), which MG-8, MG-64 point to |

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
| 0173 (Shift at Resize start): a proportional gesture makes the same Resize Edit, top-left fixed and displacement on release, and stores no proportion | → MG-23 (amended: points to UI-67 and says the entry stores no proportion); the floors → UI-68 through MG-82, unchanged; displacement → MG-24, unchanged |
| 0174 (sqlx) | reviewed, no rule here: `sqlx` is the only migrator once PostgreSQL moves to Rust, and the Prisma Next migration packages go; restated in ST-125 and ST-126 |
| 0122, 0155 and 0165, amended status blocks | reviewed, no rule here: each gained only a `Refined by` entry, 0122's for 0173 (Shift at Resize start) and 0155's and 0165's for 0174 (sqlx); no decision changed |
| Code since `3f6aa29`: PRs 508 and 509 (proportional Resize: `react-flow-adapter/src/proportional-resize.ts`, `ResourceNode.tsx`, their tests and `app/e2e/aspect-ratio-resizing.spec.ts`), 518 (triage of rust-host 15 and 16, 0174 (sqlx) and the mise ticket) and 519 (the SQLite restart proof starting its hosts by command: `test/support/restart-proof-host.ts`, `test/e2e/sqlite-persistence.spec.ts`, `conformance/http/host-process.ts`) | 508 and 509 → MG-23 (a proportional Resize commits through the free Resize's `onResize` and `onResizeEnd`); 518 and 519: no behaviour this doc states |

## Independent rerun at `343a66c` (25 November 2026)

An independent rerun of the snapshot refresh rechecked this topic against main `343a66c` (main had not moved) and both ADRs numbered 0173 at that commit. The marker is unchanged: no rule changed meaning.

| Source | Disposition |
|---|---|
| This doc's "Terms not yet in `CONTEXT.md`" working definitions | moved to `CONTEXT.md` as glossary entries (Working Space, Working read, Intake; unchanged and refused point to Completion outcome, and Space Resource to its existing entry); the doc's Terms line now points to them, and `check-glossary.py` holds every term it names to an entry. Some definitions were shortened as they moved; each clause left out is stated by a rule (a refused attempt's refusal code: the Map table and MG-8). Where two docs defined a term differently, the entry states both docs' meaning |

## Remove from Map (15 December 2026)

| Source | Disposition |
|---|---|
| [Maintainer ruling on #757](https://github.com/tobyhede/infinity-cube/issues/757#issuecomment-7721576969) | → MG-19. One press removes the selected Resources in one Edit. If any selected Resource has left the Map, the refusal writes nothing (ED-15), preserving intervening Edits. |

## Refresh to `a4741d2` (2 January 2027)

The snapshot moved from `343a66c` to `a4741d2` and to every ADR accepted there through 0205. Since ADR 0175 the lock records coverage, so this refresh worked from the pending list of `python3 scripts/adr_snapshot.py check`. Each pending accepted ADR was read for rules this doc owns.

| Source | Disposition |
|---|---|
| 0107 | reviewed, no rule here: storing and serving SVG; owned by Space and Resources (SR-63) and Storage (ST-76), and RD-4 for how it is drawn |
| 0138 | reviewed, no rule here: a shortcut is a key bound to a named command; owned by UI |
| 0163 | reviewed, no rule here: proposed at the last refresh and accepted on 23 December 2026; a close waits ten seconds for the last write, then asks; owned by Storage (ST-122) |
| 0176 | reviewed, no rule here: four answers the Rust SQLite repository keeps; owned by Storage (ST-7, ST-20, ST-127) |
| 0177 and 0183 | reviewed, no rule here: the Rust PostgreSQL store's locks, isolation levels, failures and connection settings; owned by Storage |
| 0178 Opening changes no size and moves nobody, and sends no size hint | → MG-26, MG-27, and MG-88’s tombstone |
| 0178 the Edit size and the displacement while an editor is drawn | not restated: retired by 0192. A stored `editSize` is kept → MG-86 |
| 0179 and 0185 | reviewed, no rule here: the Rust, Node and pnpm pins; owned by Storage and the contributor docs |
| 0180 a Map entry key and an Edge’s ends are not refused for their letter case; one in upper case names no Resource | → MG-4 for the key. The rule for a Resource’s own id sent → SR, ST |
| 0181 | reviewed, no rule here: a Space window on a SQLite file or a PostgreSQL database; owned by Storage (ST-121, ST-122, ST-131) and UI |
| 0186 and 0187 | reviewed, no rule here: what the desktop installer replaces, and which build it selects; owned by Storage |
| 0188 and 0189 | reviewed, no rule here: a new Space's folder name, and what Recent and quit record; owned by Storage (ST-131) and UI (UI-111) |
| 0190 | reviewed, no rule here: an asset's file name carries a slug; a reference in Map content counts, but Map content is unchanged; owned by Storage (ST-31, ST-34) |
| 0191 a plugin declares the Map content a new Resource stores, and Mermaid’s is Open | → MG-91 (new) |
| 0191 the diagram is scaled to fit | sent → RD-90 |
| 0191 Save commits Open | not restated: withdrawn by 0205 |
| 0192 a source edit changes nothing on the Map, and no Edit writes an Edit size | → MG-26, MG-86 (already there) |
| 0193 | reviewed, no rule here: several source edits, one Claim; owned by Editing (ED-84) and UI (UI-114) |
| 0194 and 0200 | reviewed, no rule here: the directory MCP server's contract, and the test suites' host-process package; owned by Storage |
| 0195 | reviewed, no rule here: a Reference returns to its Target’s open source edit; owned by UI (UI-55) and Editing (ED-84) |
| 0196 | reviewed, no rule here: a plugin marks the Claim it takes for a source edit; owned by Editing (ED-83) |
| 0197 a Map entry may carry a complete border, and the first choice stores all four settings | → MG-89, MG-90 (new), the data model, the operations index and the `defaultMap` table; MG-5, MG-16, MG-19, MG-21, MG-23 and MG-86 name the border with the rest of the entry |
| 0197 how the border and the selection ring are drawn | sent → RD-88, RD-89 |
| 0198 | reviewed, no rule here: the Editor Pane shares room with the Map and the stored Map is unchanged; owned by UI (UI-113) and Rendering (RD-65, RD-87) |
| 0199 a removal that would take the drawing of an open source edit is refused, a mixed selection as a whole | → MG-19 (amended: the code was in the operations index with no rule). What stays available during an edit sent → ED, UI |
| 0202 the Rust host is the only server; TypeScript keeps what a page runs | → MG-75, which names where the single-Space route initializes in each. The rest owned by Storage |
| 0203 | reviewed, no rule here: which systems validate the desktop application; owned by UI (UI-110) |
| 0204 | reviewed, no rule here: intake refuses NUL in JSON strings; owned by Storage. MG-8 and MG-64 now name NUL as SR-68 does |
| 0205 no source edit Opens or Closes a Resource, for any kind, and an Open or Close made beside one stands | → MG-27, MG-26 |
| 0064, 0070, 0084, 0095, 0114, 0118, 0122, 0124, 0139, 0142, 0149, 0155, 0156, 0157, 0158, 0160, 0162, 0169, 0171 and 0174, amended status blocks | reviewed, no rule here: each gained only `Refined by` links. Rules that restate 0142 and 0158 changed through 0197, 0191 and 0205 above |
| Issue #635: a GitHub tracking link for Reorder Graphs | → MG-39 links #632 beside its local ticket. MG-71 unchanged |
| Code since `343a66c`: renamed tests | MG-21 and MG-26 name the tests as they are now |
| 0182 a plugin chooses the size it suggests for its editor | not restated: superseded by 0192 |
| 0184 and 0201 (proposed) | dropped: proposed (drafting rule 3) |
