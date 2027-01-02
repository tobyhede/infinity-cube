# Trace: UI

For audit only. Every source rule appears exactly once in §1 or §2, with one of five dispositions:
- **→ UI-n**: kept.
- **folded → UI-n**: the source restates or implies a kept rule.
- **dropped**: with the reason.
- **sent → DOC**: it belongs to another doc.
- **→ removed (drafting rule 6)**: presentation, not a requirement.

§3 checks off what maps-and-graphs sent here. §4 groups this doc's sends by receiving doc. §5 lists code-only rules. §6 holds code notes.

Abbreviations:
- "G n" is the bullet that starts on line n of the old guide as it stood at the rewrite's baseline, commit `797b2908` (`git show 797b2908:docs/agents/ui.md`). Main's later version, `docs/agents/ui.md` at `d14ff974` (the copy the rewrite archived), numbers its lines differently after line 12.
- "M n" is the bullet of that later archived guide that starts on line n; §7 traces the bullets main added or changed.
- "rN" is the Nth rule of an ADR as numbered in the rewrite's mapping tables (`map-*.md`). Those tables were never committed, so a number cannot be looked up, and the numbers do not follow the order of the ADR's text (0028's r1, "activation is not an Edit", is the second rule its text states). Resolve a row by its description, which names the claim, and find that claim in the ADR in `docs/adr/` or `docs/adr/superseded/`.
- "DEC n" is ruling n in `../DECISIONS.md`. A ruling that changes what an accepted ADR decides is recorded as an ADR (DEC 1, C1 and C2 as ADR 0146; C3 as 0147; Navigation C2 as 0148; Rendering C1 as 0149; Space and Resources C1 as 0150; UI C2 as 0153; UI C3 as 0151; UI C4 as 0154; Storage S2 as 0152), and that ADR is what binds; `../DECISIONS.md`, "Rulings recorded as ADRs", lists them. A row below that says a rule was "struck" or "overruled" by a ruling means the ADR that records the ruling refines the source ADR.
- Docs: SR is space-and-resources.md, MG maps-and-graphs.md, ED editing.md, ST storage.md, RD rendering.md, NV navigation.md, GL `CONTEXT.md`, PROC is process docs (AGENTS.md, workflow.md, anti-slop.md, build-tooling.md).

The rule ids in `../ui.md` are append-only from this version on.

## 1. Old guide (`docs/agents/ui.md` at `797b2908`)

| Source | Disposition |
|---|---|
| G3 header (scope line) | dropped: replaced by the doc's purpose line |
| G5 application stories use the production host | sent → PROC (audit-split: workflow.md or anti-slop.md) |
| G7 Opening and editing are separate | Closed/Open offers → UI-53; Edit on Closed → UI-54; Save/Cancel/Close → UI-55; blur ends nothing → UI-56; editor swap → UI-55. "Open and Close author only `open`" sent → MG (MG-27). Sanitised renderer, no `nowheel`, no 16:9, no camera follow sent → RD |
| G8 Open Reference read-only | Offers Close and Title editing, no Edit, Save, Cancel or Target picker → UI-19. Ordinary Open by pointer, Enter, Space folded → UI-53. Draws through the Target kind's surfaces, content resolves once sent → RD. Target immutability, descendants read-only, authored like any Resource sent → SR. Create Reference copies the name and puts the caret in the Title: creation sent → SR, caret folded → UI-86. Unavailable on a Reference → UI-21. Space Resource menu groups → UI-20. `ResourceSearchCombobox` has no consumer: dropped (inventory fact, not behaviour) |
| G10 shadcn default; hand-roll a deviation | → UI-1. The `inert` dialog example dropped: reasoning, not a rule. "A contract contradicting a primitive default loses" folded → UI-1 |
| G11 Base UI and Lucide | Base UI only, `base-nova`, no `@radix-ui` → UI-2; `neutral`/CSS variables → removed (drafting rule 6). Lucide default, custom icon only for an InfinityCube meaning → UI-3 (the OPEN artwork for Meta and the shared cube are its tested instances). Palette is the product's own → removed (drafting rule 6). Manual QA report not run: dropped (status of a report, history). Version `1.7.0`, cmdk not migrated, no Anchor part, Positioner/Popup props, `null` controlled value, Dialog focus hooks: §6 code notes. `nokey` on portalled popups folded → "Keys pressed in chrome never act on the canvas" (Effects) |
| G12 every shortcut declared once | → UI-7. The guard → UI-9. No Ctrl/Meta/Alt, plain takes no Shift → UI-8. Enter/Space and Delete/Backspace aimed at a Resource → UI-10. "Don't add a listener testing `event.key`" folded → UI-7. `.nokey` not read by the guard; Save/Cancel cannot import the table; plan pointer: §6 code notes |
| G13 `Kbd`/`KbdGroup` | Shortcut hint and `aria-keyshortcuts` → UI-57. The `keyName="modifier"` registry extension: §6 code note |
| G14 Escape and commit decided by the surface | Title commits on blur, Escape reverts → UI-48. Body exits → UI-56. No surface pends several fields; creation completes on activation: sent → SR (creation, 0089) |
| G15 expected errors keep their owner | Mapping to the conducting surface, refused Title keeps its editor → UI-89, UI-90, UI-50. Persistence stays in its own states, not in the editor → UI-91. Problem Details and wire translation sent → ST. No surface prints wire prose → UI-89. Story given a structured refusal sent → PROC. Edge refusal channels → UI-90. `errorShownBy` folded → UI-50. Refusal-cascade pointer sent → ED |
| G16 where an Edit continues | "Continues at the entity it produced" → UI-86. One pending, never a queue → UI-87. Map rename needs no chrome address folded → UI-52. Invalidation on replacement and presenting → UI-87. Two adapters, addressing attribute, `staysOwed`, re-resolving on every render, `nameOnCreation`: §6 code notes. Word not in `CONTEXT.md`: sent → GL (stays out) |
| G17 operational feedback | Blocking failure as an announced alert with a focusable diagnostic, busy as one status → UI-92. `boundedDetail`, `panelClassName`, `FieldError` vs `AlertDialog`: §6 code notes |
| G18 Command Dock | One Map choice, no second control, no empty value → UI-34. Shared `ChoiceMenu` and command surface → UI-6. No layout space, floating → UI-33. Placement, grouping, glyphs are treatment: sent → PROC (0052 evidence). No second selector, no layout space for room → folded UI-33, UI-34. Responsive: no Sheet, caps and scrolls → UI-33. Presenting hides the toolbar, the way out and Retry while presenting: sent → NV. Persistence beside, never inside; no resting saving cue → UI-93. Rail carries copy links and Delete from Space → UI-20. Dock list carries Delete from Space only → UI-41. Canvas toolbar structure (`CanvasCommandToolbar`, `CanvasCommand`) → UI-14; class names §6. Ur Shape choice → UI-26. Shape glyph geometry, no kind glyph on Ur: sent → RD. `Select`/`Dialog` have no consumer: dropped (inventory fact). Space Resource creation chooses nothing; no third picker: folded → UI-41 and sent → SR. `nokey` at call sites: §6 |
| G19 chrome continuation | `'map-name'` → UI-86. `restoresFocusOnClose`, hidden sibling press: §6. `modal={false}` on the Resources list folded → UI-41 ("survives work on the canvas"). Connect purpose: hangs from the menu trigger, Escape returns to it → UI-72, UI-75; takes both dismissals, stops events reaching the canvas folded → UI-14; unmounts with close: §6. Test tips (jsdom `PointerEvent`, focus microtask): sent → PROC |
| G20 choosing a Resource is the Resources list | Two purposes → UI-41, UI-72. Refused row with reason → UI-72. New Resource row → UI-73. Choice continues at the Edge → UI-74. No second picker folded → UI-72 |
| G21 creation is one press per kind | → UI-40. No `AddResourceControl` (no default kind) folded → UI-40. Side-edge packing: treatment, sent → PROC (story evidence) |
| G22 no Sidebar, Sheet, Drawer or Tabs | → UI-33. Resources list is a popover → UI-41. Open Spaces menu sent → NV. Unwell words → UI-98. `skeleton.tsx`: dropped (code fact) |
| G23 `Textarea` for a multi-line Title | → UI-49 |
| G24 `MarkdownSourceEditor` | → UI-63 (one component, no `.cm-*` styling), UI-64 (withheld keys), UI-65 (split point, app never names it). The `@project/ui/*` import bar folded → UI-4 |
| G25 no creation pane | Creation on activation sent → SR. Refusal channels (`space-resource-create`, `map-create`, `reference-create`) → UI-90 |
| G26 styling split | Tailwind scan roots, `styles.css` contents, colocated CSS, tokens: sent → PROC. Presented-title source order and Stage CSS: sent → NV (§Presenting). Resource contrast to WCAG AA: sent → RD. Sanitised Markdown ownership folded with G29 |
| G27 structural tokens | sent → PROC |
| G28 design-system inventory | sent → PROC (the hand-roll bar itself is UI-1) |
| G29 Markdown is sanitised | sent → RD |
| G30 Open-Resource movement and motion token | sent → RD |

## 2. ADR rules

| Source | Disposition |
|---|---|
| 0033 target selected on success | → UI-76 |
| 0033 drop on empty canvas cancels; Option/Alt makes a Markdown Resource and the Edge | the key → UI-71. The release and preview sent → RD (RD-55). The Edit → MG-63 |
| 0033 handles, preview, self-drag, side not stored | sent → RD (gesture), MG (Edge) |
| 0036 r1 click selects | → UI-11 |
| 0036 r2 no body gesture Opens | → UI-11 |
| 0036 r3 double-click zoom off canvas-wide | sent → RD (RD-66); UI-11 points there |
| 0036 r4 do not wire click to Open | folded → UI-11 |
| 0036 double-click Title rename | dropped: replaced by 0065 (UI-44, UI-47) |
| 0036 `[data-selected]` reveals handles | sent → RD |
| 0042 r1 drafts local to the surface | sent → ED |
| 0042 r4 cancelling the rename keeps the created entity | sent → ED (ED-18); UI-52 points there |
| 0042 r5 refusal to the initiating surface, which keeps focus and draft | where → UI-90; the refused Markdown save → UI-59. Outcome semantics sent → ED |
| 0042 r6 nothing steals focus | retryable failure takes no focus → UI-93. Conflict and permanent rejection are focus-taking dialogs (UI-93): 0068 r17 covers the conflict dialog; for the permanent rejection the agreeing source is the old guide (G15: the Space's "existing `Alert`/`AlertDialog` states"), with the code and `app/ladle-e2e/command-dock.spec.ts` › "a permanent rejection explains itself and can be acknowledged". A drafting rule cannot narrow an accepted ADR, so the permanent rejection's focus was raised as C4 on review and closed by ruling UI C4, recorded as ADR 0154, which refines 0042 Locking and coalescing sent → ED |
| 0154 a permanent rejection, and a refused save, is a dialog that takes focus until acknowledged; a retryable failure takes none | → UI-93 |
| 0042 r8 target-bound surfaces close, canvas focused | focus → UI-88 (bug: no focus placed); surfaces closing → ED-30. Selection and Traversal history clearing sent → NV. Epoch sent → ED |
| 0042 r2, r3, r7, r9–r11 | sent → ED (r11 checklist → PROC) |
| 0047 r1–r3 | → UI-1 |
| 0047 r4 pin and browser-revalidate focus primitives | sent → PROC (build-tooling.md) |
| 0047 stay on Radix | dropped: 0050 chose Base UI |
| 0048 r1 surface decides commit and Escape | → UI-48, UI-56; Effects "Escape" |
| 0048 r2 inline Title commits on blur, Escape reverts | → UI-48 |
| 0048 r3 no field-level two-stage Escape | folded → Effects "Escape" (Escape closes the nearest surface) |
| 0048 r4 do not commit a pane field on blur because the Edit is atomic | dropped: a pane rule; no pane exists (0064, 0089) |
| 0048 Card Editor pane, Done/Cancel, `NewAlias` | dropped: the pane is gone (0064, 0070, 0089) |
| 0048, 0074 "no undo" | sent → ED (DEC 5). UI-83's Why says Undo is not built |
| 0050 r1 Base UI, `base-nova`, no mixing | → UI-2 |
| 0050 r2 Lucide default, custom icon with a named meaning | → UI-3 |
| 0050 r3 the product's own palette, not a restyle | → removed (drafting rule 6) |
| 0052 r1–r4 story parity | sent → PROC |
| 0057 r3 wording, field attribution and recovery owned by the conducting surface | → UI-89, UI-90, UI-91 |
| 0057 r3 "accepted Edit closes its surface without waiting for persistence" | sent → ED (completed is authoritative) |
| 0057 r1, r2, r4, r5, r7, r8 | sent → ED |
| 0057 r6 Problem Details | sent → ST |
| 0063 r1 source stored literally | sent → SR |
| 0063 r2 CodeMirror behind `MarkdownSourceEditor` | → UI-63 |
| 0063 r3 Escape and `Mod-Enter` belong to the surface; Tab is focus navigation | → UI-64 |
| 0063 r4 no toolbar, preview, format-on-save, panel chrome, rich text, autocomplete, dialect | → UI-64 |
| 0063 r5 lazy boundary | → UI-65 |
| 0063 `@uiw/react-codemirror` adapter | §6 code note |
| 0064 r1 content drawn on the Resource, several Open | sent → RD |
| 0064 r2 Open/Closed per entry | sent → MG (MG-27) |
| 0064 r3 Closed: Edit, Open; Open: Edit, Close; Edit on Closed opens first | → UI-53, UI-54 |
| 0064 r4 Save and Cancel replace Edit; Close visible and disabled | → UI-55 |
| 0064 r5 shared renderer; editor focused | editor focused → UI-55. Renderer sent → RD |
| 0064 r6 four exits, no blur commit, click elsewhere keeps the draft, Open after | → UI-56 |
| 0064 r7 one content edit owns the keyboard | → UI-31 (UI-32 removed: ED-37 states one authoring surface at a time) |
| 0064 r8 no `nowheel`, no 16:9, no camera follow | sent → RD |
| 0064 r9 one Resource component | sent → RD |
| 0065 r1 Title is a control; one activation; field focused and selected; heading kept; accessible name | → UI-44 |
| 0065 r2 belongs to the shared Title, not a kind | folded → UI-44 ("wherever Title authoring is available") |
| 0065 r3 `F2` | → UI-46 |
| 0065 r4 activation neither selects nor Opens | → UI-45 |
| 0065 r5 Enter or valid blur completes; Escape restores; refusal beside the field | → UI-48, UI-50 |
| 0065 r6 keyboard exit returns focus; pointer blur leaves it | → UI-51 |
| 0065 r7 no double click, no pencil | → UI-47 |
| 0067 r1–r3 `ui` owns the lazy boundary; app never imports the editor; scan enforces it | → UI-65 |
| 0070 never put Target, source, Map- or Graph-selection controls on an Open Reference | → UI-19 |
| 0070 other rules | sent → SR (Target, authoring), RD (renderer reuse) |
| 0073 one `role="toolbar"`, roving tabindex, one tab stop | → UI-12 |
| 0073 action owns treatment, canvas suppression, `holdFocus` | → UI-14, UI-58. "No `variant`/`size`": §6 |
| 0073 a cluster earns a toolbar by repeating or by count | applied → UI-79 (the Edge's controls stay a group) |
| 0073 kind and shared named groups; empty group draws nothing | → UI-13, as 0142 refines it: the commands are the plugin's, in one group named for its kind, and the shared group draws nothing |
| 0073 order: menu, kind, Open/Close last | → UI-13 (Actions, then Border with visibility, width, style and opacity (withheld throughout source editing under ADR 0193), then the Map embedding's choices before the plugin's group, M20 and 0142) |
| 0073 arrows cross group boundaries | → UI-13 |
| 0073 unavailable stays focusable, `aria-disabled`, styled by the attribute | → UI-29; the styling clause → removed (drafting rule 6) |
| 0073 tests read the attribute, not `toBeDisabled` | sent → PROC |
| 0073 keydown stop on the toolbar root | → UI-14 |
| 0073 Title not in the toolbar | → UI-17 |
| 0073 Escape and commit stay surface-decided | folded → UI-48, UI-56 |
| 0073 Tab traverses Resources, arrows one Resource's commands | dropped as written by 0102; the reach it promised → UI-18 (not built, DEC 6) |
| 0073 Alias metadata modal; Space Card kind commands | dropped: the Alias pane is gone (0070); Space Resource commands → UI-20, UI-25, UI-61 |
| 0074 r7 a destructive action names its scope and asks first where authored work would be lost; its Space may go with it | → UI-83 (including the Space Resource cascade sentence). Remove from Map → UI-85 (built; ruling UI C2 of 12 November 2026 closed C2: asks only when Edges would go, recorded as ADR 0153, which refines 0074) |
| 0153 Remove from Map asks first only when it would delete Edges, naming the Graphs that lose them; otherwise it removes at once | → UI-85 |
| 0074 other rules | sent → SR |
| 0082 one exclusive Map choice, no second control, no empty value | → UI-34 |
| 0082 activating a Graph is not that choice | → UI-35 |
| 0082 selecting is navigation | sent → NV |
| 0082 status is not a command | → UI-97 |
| 0082 no layout space from the canvas | → UI-33 |
| 0082 one surface per Space | → UI-33 |
| 0082 everything keyboard-operable, placing included; accessible names contain visible labels | → UI-36, UI-37 |
| 0082 reports persistence unasked, with the indicator's states and `openSpaceStatusLabel`'s words; `failed` ≠ `rejected`; a standing failure announces itself | → UI-93. The Dock says nothing for `settled` and `pending`, which 0082 does not forbid ("a save that worked is not news"); no sixth state or second vocabulary is added |
| 0082 names the current Space; reaches the open Spaces; an unwell one is distinguishable | → UI-38 |
| 0082 treatment list (placement, grouping, glyphs, colour, snapping, orientation, animation, name) | dropped: it names what is not a requirement. Evidence for treatment sent → PROC (0052) |
| 0082 do not give it layout space; do not restore the header row | folded → UI-33 |
| 0082 do not persist its position | → UI-39 |
| 0082 the shape freedom does not lift story evidence | sent → PROC |
| 0083 Enter completes, Escape cancels, Shift+Enter inserts a line; field grows, uniform size | → UI-49, UI-48; uniform size → removed (drafting rule 6) |
| 0083 lists, references and accessible names show the name | controls and rows → Effects "Names". Sentences that quote a Title (questions, notices, Edge labels and their names) → UI-99, the short Title (bug; ruling UI C3 of 12 November 2026 closed C3) |
| 0083 the Title control wraps the heading | → UI-44 |
| 0083 data, normalization, ladder, clamp | sent → SR (data), RD (ladder) |
| 0089 one activation places, selects, caret in the Title | caret → UI-86. Creation sent → SR |
| 0089 Space Resource refusal goes to the Dock's refusal channel | → UI-90 |
| 0089 Create Reference drawn but disabled on a Reference | → UI-21 |
| 0089 referencing an existing Space is the Resources list's add-Space row | folded → UI-41. Sent → SR |
| 0089 no creation pane, no picker, optimistic Space Resource placement | sent → SR, ED |
| 0102 commands in `NodeToolbar`, top right, outside the zoom, Dock size | → UI-15 |
| 0102 shown for the one selected Resource and a running edit; hidden while dragged or resized; hover reveals nothing | → UI-16 |
| 0102 right-click menu offers the same actions without selecting | → UI-20 |
| 0102 a click on an unselected Resource selects first, Open Markdown body included; next click edits; toolbar Edit in one press | → UI-11, UI-60 |
| 0102 kind glyph inside at top right; none when Open | sent → RD |
| 0102 band fallback without an adapter | §6 code note (stories and unit tests only) |
| 0102 `@project/ui` names no React Flow type; `renderToolbar` seam | → UI-5 |
| 0102 keyboard reach is open work | → UI-18 (not built, DEC 6) |
| 0104 toolbar: eye disabled without a Title | → UI-81 |
| 0104 Title data, identity, refusals | sent → MG (MG-64, MG-65) |
| 0105 Shape… under Colour…, same grid, disabled when Colour… is; offered on an Open Space Resource | → UI-22, UI-23, UI-25 |
| 0105 swatch keyboard (arrows, Enter/Space, ArrowLeft, type-ahead) | → UI-24 |
| 0105 legend mark in the Dock's and an Open Space Resource's Graph choices | sent → RD (the mark); the lists that carry it are UI-22, UI-25 |
| 0105 markers, connection preview, vocabulary | sent → RD, GL |
| 0112 a cross-drawing connection is refused with wording | → UI-77 (built; C1 closed with no ruling, 12 November 2026: the code words it) |
| 0112 Connect to Resource offers only the same drawn Map | → UI-72 ("this drawing's Map") |
| 0112 continuation spent only in its occurrence; dropped if that occurrence stops being drawn | → UI-87 |
| 0112 one notice area for every drawn Space; a drawn Space's notice names it | → UI-94 |
| 0112 per-Space commands, outcomes, delete confirmation; Dock acts on the canvas's Space; keyboard and rail act on the selected occurrence; drop on an inert Map refused with wording | sent → SR (SR-60 for which Space a command acts on; UI's header points there) |
| 0113 Ur created as a peer in the Dock's creation cluster | folded → UI-40 |
| 0113 Ur has no Edit | folded → UI-28 |
| 0114 a Reference's kind withholds only content actions | folded → UI-28, UI-19 |
| 0121 Shape choice on the rail, `ChoiceMenu`, one Edit per choice, offered Open and Closed | → UI-26 |
| 0122 resize control on the selected Resource, any kind, Open or Closed, where authorable | → UI-66 |
| 0122 one bottom-right control, fixed origin, draft to one Edit | → UI-67 |
| 0122 no keyboard resize | → UI-69 |
| 0122 thin rect border on a non-rectangle Shape | the frame sent → RD (RD-18); the control on its corner → UI-70 |
| 0122 Edit on a Closed Resource Opens it first | folded → UI-54 |
| 0131 Dock mark: Edits lost on reload | → UI-42, rewritten by M19: a neutral notice over the canvas, never a Dock mark |
| 0132 r4 Dock mark: Edited in this browser; the first copy includes a mapless Space's first working read; revisions never count | → UI-43 (not built, DEC 4) |
| 0132 r5 Discard local edits | the control → UI-95 (not built, DEC 4); what it does → ST-96 |
| 0006s Open is one verb across kinds | dropped: superseded; 0064 carries Open (UI-53) |
| 0039 r4 a Reference's Title is authored inline like any Resource's | folded → UI-44 |
| 0046 r3 one field never authors two Resources' Titles | folded → UI-44 and SR-32 |
| 0092 Copy link to Target | → UI-20 |
| 0106 Replace's control | → UI-53, UI-62 |
| E&P "no surface offers a Target" | → UI-19 (widened to every surface) |
| 0066 resize control rules | dropped: superseded; carried by 0122 (UI-66–UI-69) |
| 0037, 0053 | dropped: superseded (0064; 0082 carries 0053's negatives) |
| 0068 r12–r15, r17 Open Spaces, Escape never closes a Space, conflict dialog only for the active Space | sent → NV. r14's status words → UI-98 (NV-46 points there); a refused save counts as rejected → UI-100 (built; ruling Navigation C3 of 12 November 2026), with NV-84 |
| DECISIONS ruling C3 drawing an existing Edge is refused with its message | → UI-101 (Connect list row; the drag shows the ineligible mark, RD-53) |
| DEC 6 keyboard access to a Resource's toolbar kept, not built | → UI-18 |
| DEC 4 mounted edits in browser storage, not built | → UI-43 |
| DEC 5 Undo | sent → ED |
| Checkpoint 3 ruling UI C1 (closed with no ruling) | → UI-77 (built); MG-59 agrees |
| Checkpoint 3 ruling UI C2 | → UI-85; what is discarded → MG-19 |
| Checkpoint 3 ruling UI C3 | → UI-99 (bug), Effects "Names" |
| Checkpoint 3 ruling Navigation C3 | → UI-100 (built); NV-84 holds the rest |

## 3. Items received from other traces

### From trace/maps-and-graphs.md
| Sent item | Placed |
|---|---|
| R12, R27: Delete Map and Delete Graph not offered for the last one | UI-30 |
| MG-82: the resize control stops at the Closed Size | UI-68 (built: `canvas-resource-decoration.test.ts` covers it, so MG-82's "untested" can become built) |
| 0033 Connect list, new Resource beside the source | UI-73 |
| R38 Edit on a Closed Resource Opens it first | UI-54 |
| R44 resize control, its border on non-rectangle Shapes, no keyboard resize | UI-66, UI-67, UI-69, UI-70 |
| R49 Shape choice on the toolbar at every size | UI-26 |
| The connection modifier key (MG-63) | UI-71 (Option/Alt) |
| 0105 and 0121 menus | UI-22–UI-26 |
| 0104 Edge toolbar | UI-78–UI-82 |
| 0112 wording for a refused cross-drawing connection | UI-77 (built; C1 closed with no ruling). Another drawing's Resources are not offered as ends during the drag; the release is refused with a sentence on the canvas |
| 0033 target selected after a connection | UI-76 |

### From trace/editing.md

| Sent item | Placed |
|---|---|
| 0048 r1–r4; 0064 r3, r4, r6, r7; 0065 r5; 0083 Title keys | §2 rows (UI-31, UI-48–UI-56) |
| 0057 r3 wording, field attribution, recovery controls | UI-89, UI-90, UI-91, UI-93 |
| Persistence indicator words; `PersistenceNotice` with Retry and Open; the conflict dialog | UI-93 (table, including `Open <Space>`) |
| Mounted Dock mark (0131 r4, 0132) | UI-42, UI-43 |
| Focus after a replacement (0042 r8) | UI-88 (bug; the ticket is cited) |
| Delete confirmation and its "no undo" wording (DEC 5) | UI-83 (the Why says Undo is not built; the dialog's comment is code) |
| 0112 one notice area; the Edge alert region | UI-94; UI-90 |
| 0042 r5, r6 focus (replaces ED-50) | UI-90, UI-93 |

### From trace/navigation.md

| Sent item | Placed |
|---|---|
| 0065 r6 focus after Title editing | UI-51 |
| 0082 Map choice, Graph control apart, Dock reaching Open Spaces | UI-34, UI-35, UI-38 |
| Graph navigation keys (NV-13), `P` and Present from here | UI-10 keeps the key names only; what they do stays NV |
| Copy link and Open in new tab wording | UI-20 |
| 0042 r8 canvas focus after replacement | UI-88 |
| Presenting chrome accessibility (one polite status region, `sr-only` selection, `aria-keyshortcuts`, chrome from `@project/ui`) | received and returned: NV owns it (NV-89–NV-91), since it runs only while presenting |

### From trace/rendering.md

| Sent item | Placed |
|---|---|
| 0006s Open as one verb | dropped (§2) |
| 0033 target selected; modifier key | UI-76; UI-71 |
| 0036 r1, r2, r4 | UI-11 |
| 0047, 0050, 0067; 0048; 0057 r3; 0063 r2–r5; 0064 r3–r7; 0065; 0073; 0082 | §2 rows |
| 0070 no editor control on a Reference | UI-19 |
| 0083 names, search, keys | Effects "Names", UI-99, UI-41, UI-49 |
| 0102 toolbar, keyboard reach, `renderToolbar` | UI-15, UI-16, UI-18, UI-5 |
| 0105 Graph menu | UI-22–UI-25 |
| 0112 refusal wording | UI-77 (built) |
| 0114 content actions | UI-28 |
| 0121, 0122 resize control and Shape choice | UI-66–UI-70, UI-26 |
| G§b1 Connect to Resource and key commands | UI-72–UI-75, UI-10 |
| G§b3 Edge toolbar, reveal, keyboard | UI-78–UI-82 |
| G§b6 controls reach the Resource only with their operation | §6 code note |
| G§b11 resize floor | UI-68 |
| G§Camera b3 presenting keys | returned → NV (presenting) |
| G§RF b5 arrow keys | UI-10 (key names; travel is NV-13) |
| RD-64 zoom control | UI-96 |

### From trace/space-and-resources.md

| Sent item | Placed |
|---|---|
| 0039 r4; 0046 r3 | folded → UI-44 |
| 0063 r2–r5 | UI-63–UI-65 |
| 0070 r4 no source editor, r9 | UI-19 |
| 0074 r7 confirmation, "its Space may go with it" | UI-83 |
| 0083 r2 surfaces, r7, r8, r15 | Effects "Names", UI-99, UI-44, UI-49 |
| 0089 r1 select and caret, r3 list row and drag, r5 refusal channel, r7 disabled Create Reference | UI-86, UI-41, UI-90, UI-21 |
| 0112 continuation, notice area, cross-drawing wording | UI-87, UI-94, UI-77 |
| E&P line 37 `target` read (a target's Maps and Graphs, live where open) | UI-25 (where the selection menus' choices come from); moved from UI-83 after the cross-doc audit |
| 0113 Dock creation cluster | UI-40 |
| E&P "no surface offers a Target" | UI-19 |
| The short Title question | UI-99 (bug; ruling UI C3) |
| (SR sent 0112's "which Space a command acts on" here; it is drawn-Map policy and SR-60 now holds it) | pointer in UI's header |

### From trace/storage.md

| Sent item | Placed |
|---|---|
| 0057 r3 | UI-89 |
| "Edits lost on reload" (0131 r4) | UI-42 |
| "Edited in this browser" and Discard local edits (0132 r4–r5, not built) | UI-43, UI-95 |

## 4. Sent to other docs

**space-and-resources.md (SR):**
- G8, 0070: Reference Target immutability, read-only descendants, authored like any Resource.
- G14, G25, 0089: creation completes on activation, no creation pane, a Space Resource chooses nothing, referencing an existing Space.
- 0063 r1: Markdown source stored literally.
- 0112: drawn-Map policy, which Space the Dock, keyboard and toolbar act on (SR-60), a drop on an inert Map refused with wording.
- 0074 ownership and cascade.

**editing.md (ED):**
- 0042 r4 a rename after a creation (ED-18); 0064 r7 one content edit, folded into ED-37 (UI-32 removed).
- 0042 r1–r3, r5 (semantics), r6 (locking, coalescing), r7, r9, r10; replacement epoch.
- 0057 r1, r2, r4, r5, r7, r8; "an accepted Edit closes its surface without waiting for persistence".
- Availability as a definition (UI-31 points to it).
- "No undo" lines in 0048, 0074 and `DeleteConfirmation.tsx` (DEC 5).
- G15 refusal-cascade pointer.

**storage.md (ST):** 0057 r6 and G15: Problem Details and the adapter's one translation.

**rendering.md (RD):**
- 0036 r3 double-click zoom (RD-66); 0033 empty and off-canvas release (RD-55); 0122 Shape frame (RD-18).
- 0064 r1, r5 (renderer), r8, r9; G7 no `nowheel`, 16:9 or camera follow.
- G29 sanitised Markdown; G30 Open-Resource motion; G26 Resource contrast.
- 0102 kind glyph placement; G18 Shape glyph geometry and no glyph on Ur.
- 0105 legend mark, markers, connection preview.
- 0036 handle reveal on selection; 0033 gesture.
- `docs/agents/rendering.md`'s Edge-chrome bullet (at `797b2908`) is RD's source; RD should point here for the Edge controls (UI-78–UI-82).

**navigation.md (NV):**
- Presenting chrome accessibility, received from NV and returned (NV-89–NV-91).
- 0082 "selecting is navigation, not an Edit".
- G18: presenting withdraws the Dock, `PresentingChrome` carries the way out, a persistence failure and Retry stay reachable while presenting (`app/e2e/http-persistence.spec.ts` › "Retry remains reachable while presenting and persists the failed Edit"; `app/ladle-e2e/command-dock.spec.ts` › "presenting removes the whole command surface").
- Presenting keys (`PRESENTING_KEYS` in `app/src/key-bindings.ts`).
- G22 and 0068 r12–r15, r17: the Open Spaces menu, Escape never closes a Space, a conflict dialog only for the active Space.
- 0042 r8 selection and Traversal history clear on replacement.
- G26 presented-title CSS order and the Stage's CSS.
- The arrow keys' travel along the Active Graph and `P` (UI-10 names the keys only).

**CONTEXT.md (GL):** G16 "continuation" stays out of `CONTEXT.md` (a surface's state machine, not the authored world).

**PROC:**
- G5 application stories use the production host.
- 0052 and G28 story parity and the design-system inventory; G18, G21 and 0082 treatment held by stories.
- G26 styling split, G27 structural tokens.
- 0047 r4 pin and revalidate primitives (build-tooling.md).
- 0073 tests read `aria-disabled`, not `toBeDisabled`.
- G15 a story handed a structured refusal; G19 jsdom and Base UI test tips.

## 5. Code only

Rules no source states, kept under drafting rule 5 (code plus a test, contradicted by nothing):
- UI-16, second sentence: Open and Close keep the Resource selected and its toolbar drawn.
- UI-27: a menu command confirms or announces its failure.
- UI-31's list of what makes what unavailable (the principle is `CONTEXT.md`'s Availability).
- UI-40: Image's press opens a file picker (the four peers are G21's).
- UI-41: search over every Title Line, kind and Spaces filters.
- UI-62: the image-replacement running shape.
- UI-78, UI-80: Edge focus and the Enter/Escape reach (stated only in `docs/agents/rendering.md` at `797b2908`, RD's source).
- UI-86: a keyboard Add from the Resources list keeps the caret there.
- UI-94: the notice area's placement above the Dock and its dismissal (0112 states one notice area only).
- UI-96: the zoom control (RD sent it; no ADR states it).
- UI-25: where the selection menus' choices come from (SR sent EP 37; no ADR states it).
- UI-84: the Delete question's opening caret, its return of the caret, and its withheld answers while deleting (0074 asks only that it asks). At the baseline the caret opened on Cancel; main moved it to Delete (commit `7efc2add`, "Open Delete from Space on Delete"), and UI-84 follows main.
- UI-10's Space (Full View) and the absence of any Enter binding, UI-102 to UI-106 and UI-108: the Canvas commands, the one dispatcher, the shortcuts sheet, Full View and the theme choice (ADR 0138, which states the first two, is proposed and so left out by drafting rule 3; its built parts are kept here under drafting rule 5).
- UI-109's detail beyond 0142's sentence: a key acting in the drawing the deepest Claim is inside, Close withdrawn and the chooser unavailable on the outer Claim's Resource, the Dock's Present unavailable.
- UI-62's drop on the picture, single-file refusal and polite status (0142 states only that Replace runs as exclusive work under a Claim).
- UI-90's plugin refusals shown in the plugin's rect.
- UI-4: the bar on Base UI, cmdk and Lucide outside `@project/ui` (only the editor half is 0067's).
- UI-10's `C`, arrows, Shift+arrows, `P` and Escape bindings come from the binding table (G12 states the table, not each key).
- UI-112: the Resource and Edge toolbars' tooltips, opened on hover and on keyboard focus and contained in each command's name, and the Edge Title toggle's icon drawing its action (issue 653; no ADR).
- UI-55's name for the tab of a Resource drawn inside an Open Space Resource's Map: the Space glyph and the Space Resource's name, a slash and the Resource's kind glyph as marks, then the Resource's name; the close control and discard question carrying the slash, the question quoting both short Titles; no prefix for a blank Space Resource name (the tab name from the Editor Pane design story › Nested, PR 722, and the maintainer's comment on issue 719, 10 December 2026; the close control and discard question from the review comments on PR 731, https://github.com/tobyhede/infinity-cube/pull/731#discussion_r4882645798 and #discussion_r4883000355; the blank name from https://github.com/tobyhede/infinity-cube/pull/731#discussion_r4883000348; no ADR, as `docs/agents/workflow.md` keeps UI treatment out of ADRs).

## 6. Code notes (not requirements)

- **Undo wording.** The delete question's visible words say nothing about undo, so UI-83 holds after Undo ships. Two code comments still say "V1 has no undo" (`app/src/components/DeleteConfirmation.tsx:23`, `app/src/resource-rail-actions.tsx:172`); they must change when Undo is built (DEC 5).

- **Controls carry their operation** (RD G§b6): a plugin is handed a commit only where the surface offers it (`ui/src/PluginResource.tsx`), so presence of the commit is the whole capability (0142: a capability is present or absent).

- **Primitives.** `@base-ui/react` 1.7.0. Base UI has no Anchor part: a non-trigger anchor is a ref handed to `PopoverContent`'s `anchor`. Positioning props belong to `Positioner`, popup props to `Popup`. A controlled choice ignores the `null` from `onValueChange`. A modal with its own starting field sets `initialFocus={false}` and `finalFocus={false}`.
- **cmdk** behind `Command` is not migrated; any `@radix-ui` in the lockfile is cmdk's transitive dependency, not a UI-2 breach.
- **`nokey`** sits on every portalled popup and on chrome outside the canvas, because React Flow subscribes its delete key on `document`. The key guard (`keyBelongsElsewhere`) does not read `.nokey`; `NOT_A_CANVAS_COMMAND` in `app/src/canvas-commands.ts` does.
- **Save and Cancel** live in the Markdown plugin's view (`plugin-markdown/src/view.tsx`, `keyshortcuts`), which cannot import `app`'s binding table; `Kbd` carries a local `keyName="modifier"` extension to keep when refreshing the registry file.
- **Continuation.** `continuation.ts`; targets `resource | edge | canvas | control`; the one chrome address is `'map-name'`, spent by `ChromeContinuation` through `data-continuation-control`; `CanvasContinuation` re-resolves on every render; the New Map row raises `restoresFocusOnClose` so the menu does not take the caret back.
- **Resources list.** `modal={false}` declines the dismissals a drag onto the canvas produces; in its Connect purpose it takes them, and unmounts with its close so `CanvasContinuation` can focus the Edge.
- **Toolbar parts.** `CanvasCommandToolbar` and `CanvasCommand` (shared surface, root keydown stop, `nodrag nopan`, `holdFocus`); `ResourceRailActions`/`ResourceRailAction`; no `variant`/`size` per action. Without a React Flow adapter the toolbar draws in the Resource's band, always shown (stories and unit tests).
- **Status panels.** `StatusFailure` (`boundedDetail`, `panelClassName`) and `StatusBusy`; distinct from `FieldError` and `AlertDialog`.
- **Editor.** `@uiw/react-codemirror` behind `MarkdownSourceEditor`; `PANE_OWNED_KEYS` is `Escape` and `Mod-Enter`; `indentWithTab: false`.
- **MG-82** can move to built: `app/test/canvas-resource-decoration.test.ts` › "offers resize on every kind, Open or Closed, where the Map may be authored" asserts the `minWidth`/`minHeight` floor.

## 7. Sources since the baseline

Main moved on after the rewrite's baseline (commit `797b2908`). These are the rules main's later ADRs and guide add or change that feed this doc. "M n" is a bullet of `docs/agents/ui.md` as main left it, at `d14ff974`.

### Guide bullets main added or changed

| Source | Disposition |
|---|---|
| M8 an Open Reference Resource draws its Target through the host-owned embedding, passing its own Title and rename; a Reference to an Image is the picture, renamed from the rail; notes in place of a deleted, forbidden or self-containing Target | → UI-19. The embedding's notes and the refused late Title commit sent → RD |
| M12 a Space answers keys through one dispatcher; a command answers by its id; a covering surface decides what answers; a canvas key is a Canvas command whose aim picks its guard and whose availability its item draws from | → UI-103, UI-102, UI-7 |
| M12 Space (Full View), Delete and Backspace aimed at a Resource through `NOT_A_CANVAS_COMMAND` | → UI-10 |
| M12 `?` opens the shortcuts sheet, read from the table for the reader's mode; menu items carry their key; the Dock's default Create names `C` | → UI-104 |
| M13 Full View: Space or Read in Full View draws the Resource on the Stage over the canvas, read-only, with the Dock above; App state alone; ends when the Resource leaves the canvas or the surface stops taking selection | → UI-105 |
| M13 inside Full View the arrows walk the Active Graph, Space and Escape leave, Enter does nothing; modal, the canvas inert, `C`, `F2` and `P` do nothing; no Full View in a drawn Map | → UI-106; the drawn-Map clause → UI-105 |
| M14 `PluginResource` announces each plugin command's `keyshortcuts` | folded → UI-57 |
| M15 the body's exits are the Markdown plugin's, through the host's source editor | folded → UI-56 |
| M19 a fact that is not a failure is a neutral notice in the shell, never a Dock mark; `MountedEditsNotice` | → UI-42 |
| M20 `Dialog` has one consumer, the shortcuts sheet | §6 (inventory fact) |
| M22 a Space Resource row names the Map and Graph it shows; a Space row reads "New Space Resource"; a Space row is withheld while an unplaced Space Resource frames it | → UI-107 |
| M24 `MapTitle` sets `multiline` | folded → UI-49 |
| M26 the host's source editor is a second consumer of the split point | folded → UI-65 |
| M27 every creation a plugin declares reports on one `resource-create` channel unless the asking surface keeps the sentence | → UI-90 |
| M28 everything inside the rect is the plugin's; the host keys no style on a kind; `target-canvas.css`; contrast in both themes | sent → RD (drawing), PROC (stylesheet layout) |
| M31 a plugin's view has no design-system primitives yet; a refusal it draws keeps `role="alert"` | sent → PROC (the design-system gap); the refusal's place → UI-90 |

### ADR 0138 (proposed)

| Source | Disposition |
|---|---|
| r1 a shortcut is a key bound to a named command with a stable id | → UI-102, UI-7, kept as code only (§5): the ADR is proposed (drafting rule 3) and the code builds this part |
| r2 one dispatcher reads each press once, applies the shared guard and then its context's narrower one | → UI-103, UI-9 (code only) |
| r3 a Canvas command's aim, the Maps it serves, its three availability answers and one run path | → UI-102 (code only) |
| r4 the key takes the press only when its command is available, otherwise stays silent | → UI-102 (code only) |
| r5 the keymap is data; a reader's overrides kept in that browser's `localStorage`; the WCAG 2.1.4 switch; keys that cannot be remapped; a press bound twice refused | dropped: proposed (drafting rule 3) and not built |
| r6 the editor's Save and Cancel stay outside the keymap | §6 code note ("Save and Cancel") |

### ADR 0142

| Source | Disposition |
|---|---|
| the canvas owns the rect, selection, Edges and Map actions; the plugin owns everything inside its outline | sent → SR, RD |
| commands are data a plugin emits and the canvas draws | → UI-13 |
| a Claim: the deepest holds the keyboard and shows its commands | → UI-109 (its toolbar drawn: UI-16) |
| Claims nest; a sibling is refused; exclusive work withdraws authoring and navigation | sent → ED |
| Open and Closed are a plugin's Map content; no Edit, command or key opens a Resource but its plugin's own | → UI-10 (Enter bound to nothing), UI-53, UI-28 |
| a plugin may hint at a size on Open | sent → MG |
| a Markdown Resource's edit is its own Claim, source editor and draft | → UI-55, UI-56, UI-59, UI-63 |
| Image's Replace runs as exclusive work under a Claim | → UI-62 |
| an embedding is host-owned; its commands come from what the plugin passes (`select`, `claim`) | → UI-25, UI-61 |
| a Reference Resource embeds its Target on a surface offering no authoring of it, passing its own Title and rename | → UI-19 |
| the Stage and Full View draw a Resource by its plugin (`PresentedPluginResource`) | → UI-105; the Stage sent → NV (NV-61) |
| each Resource drawn inside its own failure boundary | sent → RD |
| creation is a plugin's declaration, carried out by the host; list order decides | → UI-40; the rest sent → SR |
| the default plugin draws a Resource whose kind no plugin draws | sent → SR; its Stage drawing → NV (NV-61) |

### Other ADRs

| Source | Disposition |
|---|---|
| 0139 the selection ring is the border drawn again in its own colour, in every theme | sent → RD (the ring's colour is drafting rule 6 there) |
| 0140 a presented Space Resource draws its Map | sent → NV (NV-61) |
| 0144 r1 a Space row frames its Space with a new Space Resource and never reuses one | → UI-107 |
| 0144 r2 the row is withheld while the list holds an unplaced Space Resource framing that Space | → UI-107 |
| 0144 r3 a Space Resource placed on another Map withholds nothing | → UI-107 |
| 0144 r4 withholding is decided over the list's source; counts and the empty sentence read the same set | → UI-107 |

## Refresh to `a0f5066` (21 November 2026)

The snapshot marker moved from `9e9b094` to `a0f5066` and to accepted ADRs through 0166. Each ADR accepted above the old marker was read for rules this doc owns, and the product code merged since `9e9b094` was read for behaviour this doc states. ADR 0163 is proposed and is not incorporated (drafting rule 3).

| Source | Disposition |
|---|---|
| 0157 WebKit is a supported engine; CI runs the end-to-end suite in a WebKit project; the desktop application declares a minimum macOS and WebKitGTK version | → UI-110 (**not built**). See [the later WebKit status](#webkit-in-ci-26-december-2026). Its platform-floor wording sent → PROC (`docs/agents/build-tooling.md`) |
| 0158 a Mermaid Resource offers and runs Edit, Open and Close exactly as a Markdown Resource does | → UI-53 |
| 0159 | reviewed, no rule here: intake refusals for a repeated Resource id and order-independent answers; restated in SR-6, SR-30, MG-86 and ST-117 |
| 0160 | reviewed, no rule here: JSON text holding a lone surrogate is refused at Import and at a commit; restated in Storage (ST-22, ST-77, ST-118, ST-119) |
| 0161 | reviewed, no rule here: hosts refuse a cross-site change with 403 `forbidden`; restated in ST-123 |
| 0162 | reviewed, no rule here: every host locks the directory it runs; restated in ST-124 |
| Code since `9e9b094`: the Dock's vertical column width counts its Creates (`--command-dock-creates` in `CommandDock.tsx`); `describeAggregateRefusal` takes the wire form of a refusal | removed (drafting rule 6): column width is styling; the refusal type change alters no sentence |
| 0164 the word ADR 0164 retires names nothing: a person is shown a Space; the directory, its run, origin and lock are an Aggregate; what is presented is a presented Graph, one run through it a presentation | → UI-95 and the rules PR 504 reworded in the same change on main |
| 0166 | reviewed, no rule here: a preview build makes no compatibility promise; restated in ST-36 |
| Code since `17aab57`: PR 504 (ADR 0164's rename sweep) and PR 511 (preview builds, `infinity-cube init`, the release workflow) | wording only here |
| Maintainer ruling, 21 November 2026 (Editing C4, option (b)): a title holding a lone surrogate is refused where it is written | → SR-68 (**not built**), which UI-50 point to |

## Refresh to `f6e01b9` (21 November 2026)

The snapshot marker moved from `a0f5066` to `f6e01b9`; the highest accepted ADR is still 0166. Each change main merged between them (PR 506, PR 502) was read for behaviour this doc states.

| Source | Disposition |
|---|---|
| 0165 | reviewed, no rule here: Prisma Next and `sqlx` apply one schema history in two encodings, held equal by tests; restated in ST-125 |
| Code since `a0f5066`: PR 506 (the plain-SQL migrations under `migrations-sql/` and their tests) and PR 502 (the README's Running and SQLite sections, the `infinity-cube` plugin skills, and Storage ST-126–ST-128) | no behaviour this doc states |

## Refresh to `3f6aa29` (24 November 2026)

The snapshot marker moved from `f6e01b9` to `3f6aa29` and to accepted ADRs through 0172; no ADR 0170 is on main at that commit. Each ADR accepted above the old marker was read for rules this doc owns, and each change main merged since `f6e01b9`'s refresh (PR 503) was read for behaviour this doc states. The 0171 row was recorded under the previous refresh when PR 527 restated it, and is moved here.

| Source | Disposition |
|---|---|
| 0167 the page's no-modifier rule and ADR 0138's keymap govern the keys the page answers, not a native menu's accelerators, which are the platform's (`CmdOrCtrl+N`, `CmdOrCtrl+O`, `CmdOrCtrl+Q`) | → UI-8. The menus themselves → ST (ST-121) |
| 0167 no home window; creating a Space only when asked | reviewed, no rule here: windows and creation → ST (ST-121, ST-131) |
| 0168 `CmdOrCtrl+W` and, on Linux and Windows, `F11` | → UI-8. The menus, Help and Check for Updates… → ST (ST-121) |
| 0169 | reviewed, no rule here: a preview build is a normal release the updater finds at `releases/latest`; restated in ST-130 |
| 0171 the desktop application's Start window | → UI-111 (**built**, but Recent's entries until ST-131 keeps a history), its layout and controls from the design accepted in `.scratch/start-window/issues/01-design-the-start-window.md`; its open details → Open questions; a write failing after Create Space → UI-111 (the form kept, ticket 02); its behaviour → ST-131 (the Start window and New Space **built**, reopening and Recent **not built**) |
| 0172 | reviewed, no rule here: the Start window's page is an entry of the shell's own build; restated in ST-131. UI-111's components from `@project/ui` are unchanged by where the page is built |
| Code since PR 503: PR 517 and PR 524 (the native menus' accelerators), PR 527 (the Start window's page, `app/src/start-refusal.ts`, and `@project/ui`'s `Item` components, `FolderOpenIcon` and `Button`'s `link` variant) | → UI-8 and UI-111, reconciled on main with each PR; no other UI behaviour changed |

## Refresh to `343a66c` (25 November 2026)

The snapshot marker moved from `3f6aa29` to `343a66c` and to accepted ADRs through 0174: [Shift at Resize start keeps the Resource’s proportions](../../adr/0173-shift-at-resize-start-keeps-the-resources-proportions.md) (0173) and [sqlx is the only migrator once PostgreSQL moves to Rust](../../adr/0174-sqlx-is-the-only-migrator-once-postgresql-moves-to-rust.md), which also carried 0173 at that commit and was renumbered 0174 on 25 November 2026, called here 0173 (Shift at Resize start) and 0174 (sqlx); no ADR 0170 is on main. Each ADR accepted or amended above the old marker was read for rules this doc owns, and each change main merged since `3f6aa29` (PRs 508, 509, 518 and 519) was read for behaviour this doc states.

| Source | Disposition |
|---|---|
| 0173 (Shift at Resize start): Shift at Resize start keeps the current Map rect's ratio for the whole drag, Shift pressed later does not, and the top-left stays fixed | → UI-67, where main's PR 509 restated it |
| 0173 (Shift at Resize start): release writes the previewed size and its displacement in one Resize Edit, and cancellation discards the draft | → UI-67 (amended: the Edit is named a Resize Edit writing size and displacement, pointing to MG-23 and MG-24) |
| 0173 (Shift at Resize start): both Closed Size floors hold while scaling proportionally (400 × 300 → 260 × 195, 600 × 200 → 438 × 146) | → UI-68, where main's PR 509 restated it |
| 0173 (Shift at Resize start): the ratio is the stored Map rect, and Shift on the control never changes selection | → UI-67; the selection side → NV-9 (amended to point here) |
| 0174 (sqlx) | reviewed, no rule here: `sqlx` is the only migrator once PostgreSQL moves to Rust, and the Prisma Next migration packages go; restated in ST-125 and ST-126 |
| 0122, 0155 and 0165, amended status blocks | reviewed, no rule here: each gained only a `Refined by` entry, 0122's for 0173 (Shift at Resize start) and 0155's and 0165's for 0174 (sqlx); no decision changed |
| Code since `3f6aa29`: PRs 508 and 509 (proportional Resize: `react-flow-adapter/src/proportional-resize.ts`, `ResourceNode.tsx`, their tests and `app/e2e/aspect-ratio-resizing.spec.ts`), 518 (triage of rust-host 15 and 16, 0174 (sqlx) and the mise ticket) and 519 (the SQLite restart proof starting its hosts by command: `test/support/restart-proof-host.ts`, `test/e2e/sqlite-persistence.spec.ts`, `conformance/http/host-process.ts`) | 508 and 509 → UI-67 and UI-68; the axis-driven size and whole canvas units in UI-67 restate `proportionalSize`, not the ADR; the interactive deviation PR 509 records in `app/stories/design-system-inventory.ts` is an engineering record under the `shadcn-first-ui` skill, no rule. 518 and 519: no behaviour this doc states; 519's restart proof addresses the chrome through `test/support/restart-proof.ts`, which it did not change |

## Independent rerun at `343a66c` (25 November 2026)

An independent rerun of the snapshot refresh rechecked this topic against main `343a66c` (main had not moved) and both ADRs numbered 0173 at that commit. The marker is unchanged: no rule changed meaning.

| Source | Disposition |
|---|---|
| This doc's "Terms not yet in `CONTEXT.md`" working definitions | moved to `CONTEXT.md` as glossary entries (Toolbar, Command Dock, Surface, Unavailable, Editing, Full View, Notice, Continue at); the doc's Terms line now points to them, and `check-glossary.py` holds every term it names to an entry. Some definitions were shortened as they moved; each clause left out is stated by a rule. Where two docs defined a term differently, the entry states both docs' meaning |
| Clause "to within a canvas unit of rounding" in UI-67, added by the refresh to `343a66c` | qualifies 0173 (Shift at Resize start), which states no rounding → conflict [C5](../conflicts/ui.md), closed by ruling UI C5 (25 November 2026, DECISIONS): whole canvas units are detail 0173 does not state; UI-67 built |

## Remove from Map (15 December 2026)

| Source | Disposition |
|---|---|
| [#757](https://github.com/tobyhede/infinity-cube/issues/757#issuecomment-7721576969) | → UI-85. One answer covers the whole selection. The notice explains that refusal leaves the Map unchanged (MG-19, ED-15). |
| [#785](https://github.com/tobyhede/infinity-cube/issues/785) (19 December 2026) | → UI-85. Where focus goes when nothing is asked, which no ADR decides. |
| [#786](https://github.com/tobyhede/infinity-cube/pull/786) (19 December 2026) | → UI-85. Where focus goes when the answer to a question is refused, which no ADR decides. |

## WebKit in CI (26 December 2026)

| Source | Disposition |
|---|---|
| [#642](https://github.com/tobyhede/infinity-cube/issues/642): the end-to-end suite runs in a WebKit project beside Chromium, on every pull request, inside the `CI passed` gate | → UI-110 (**built** for the WebKit project) |
| #642: which tests stay in Chromium, which no ADR decides | → UI-110. The five that drive the browser through the Chrome DevTools Protocol: two touch resizes, two touch connections and the crashed presenting window. |
| #642: whether the Ladle story suite also runs in WebKit, which ADR 0157 leaves to this change | → UI-110. It does not: nothing ships a story, and the application suite is what runs in WebKit. The Mount proof and the database restart proofs stay in Chromium for the same reason. |
| #642: the minimum macOS and WebKitGTK, which ADR 0157 leaves to testing | → UI-110: macOS 15.2 and WebKitGTK 2.46.1 (**built** for the declaration in the bundle and the `.deb`; the `.rpm`'s minimum and the suite on those systems **not built**). The platform-floor rule in `docs/agents/build-tooling.md` restates them. |
| #642: the distributions the Linux bundle targets, which no ADR decides | → UI-110: Debian 12 and 13, Ubuntu 22.04 and 24.04, for the `.deb`. None chosen for the `.rpm`. |

## Refresh to `a4741d2` (2 January 2027)

The work list is the pending accepted ADRs that `python3 scripts/adr_snapshot.py check` named at `a4741d2`. Each was read in full for rules this doc owns. ADRs 0184 and 0201 are proposed and left out (drafting rule 3). ADR 0182 is superseded by 0192.

| Source | Disposition |
|---|---|
| 0107 | reviewed, no rule here: storing SVG and serving every stored image sandboxed; storing and serving → ST, an Image Resource's picture → SR |
| 0138 a shortcut is a key bound to a named command; one dispatcher; a Canvas command's aim, Maps, availability and one run path | → UI-7, UI-9, UI-102, UI-103, now sourced to the ADR. This replaces the "ADR 0138 (proposed)" dispositions in §7 |
| 0138's note of 14 November 2026: `?` is retired, and the sheet opens from the Command Dock and `Ctrl+/` (`⌘/` on macOS) | → UI-104 (**bug: code differs**), UI-8 (the one exception to its modifier rule), UI-10, UI-106, Bugs |
| 0138 the keymap as data, a reader's overrides in that browser, the WCAG 2.1.4 switch, the keys that cannot be changed | → UI-115 (**not built**) |
| 0138 Enter and Shift+Enter commands | dropped: its own note says to read them against 0142, which leaves Enter bound to nothing on the canvas (UI-10) |
| 0176 | reviewed, no rule here: answers of the Rust SQLite repository → ST |
| 0177 | reviewed, no rule here: the Rust PostgreSQL store's locks → ST |
| 0178 Edit begins from Closed without Opening; content that cannot be read begins no edit | → UI-53, UI-54 (rewritten; **bug: code differs** became **built**) |
| 0178 the Edit size, the in-place editor, Open and Close unavailable while editing | dropped: retired by 0192 and 0205. Opening keeps a size → MG and RD |
| 0179 | reviewed, no rule here: the Rust toolchain pin; engineering process → `docs/agents/build-tooling.md` |
| 0180 | reviewed, no rule here: lower-case Resource ids → ST, SR |
| 0181 opening a SQLite file and connecting to a PostgreSQL database, each offered where a folder is | → UI-111, UI-8 (the menu items carry no accelerator). The windows, origins and passwords → ST-121, ST-122, ST-131 |
| 0183 | reviewed, no rule here: PostgreSQL's unlocked writes → ST |
| 0185 | reviewed, no rule here: mise pins Node and pnpm; engineering process → `docs/agents/build-tooling.md` |
| 0186, 0187 | reviewed, no rule here: the macOS installer and the builds it follows → ST-130 |
| 0188 the folder name shown as the name is typed; the name rules; the refusals on Name | → UI-111, where main restated it. The folder name itself → ST-131 |
| 0189 a Recent entry that cannot open stays, says why and offers Try again and Remove; Remove takes effect once saved; a creation is not offered from Recent | → UI-111 (amended: Try again for a folder or file that is gone; **bug: code differs**, it offers Remove alone) |
| 0190 | reviewed, no rule here: asset file names in an exported Aggregate → ST |
| 0191 a Mermaid diagram scaled to fit; a new Mermaid Resource stored Open | reviewed, no rule here: drawing → RD; creation → SR and MG. Its Open after Save is withdrawn by 0205 → UI-56 |
| 0192 a source edit drawn in the Editor Pane; leaving the Map held and Full View withdrawn; the pane's place owned by the browser | → UI-31, UI-55, UI-60, UI-105, UI-113, UI-118. The camera → RD; the hold → NV-92. Its one edit, no layout space and Escape as Cancel are replaced by 0193 and 0198 |
| 0193 tabs, one selected; Save on the selected edit; each tab closes its own; a changed draft asks; Escape discards nothing | → UI-55 to UI-59, UI-64, UI-109, UI-114. Drafts, parking and the Claim → ED-84. Its withdrawal of the canvas is replaced by 0199 → UI-31 |
| 0194 | reviewed, no rule here: the directory MCP server → ST |
| 0195 an Open Reference Resource's Edit returns to its Target's open source edit | → UI-19, UI-28, UI-55, UI-116 |
| 0196 a plugin marks the Claim it takes for a source edit; while one is open only another marked Claim is granted | → UI-31 (a command that takes a Claim of its own waits). The mark → ED |
| 0197 the Border menu: what it offers, when it applies, what hiding keeps | → UI-13, where main restated it. What is stored → MG; drawing and the selection ring → RD |
| 0198 the Editor Pane shares room with the Map; side, sizes and stacking; the Dock scrolls and keeps its 24px targets | → UI-113 (amended), UI-118 (new). The starting share and the reveal margin: presentation (drafting rule 6) or RD |
| 0199 independent Map authoring beside open source edits | → UI-31 (rewritten: the old rule made adding a Resource and all other authoring unavailable), UI-13 (the sentence withholding Border is removed) |
| 0199 protection for every open source edit, its reason and a mixed selection refused whole | → UI-116 (new), UI-25 and UI-109 for the drawn Map |
| 0199 a temporary interaction owns the keyboard | → UI-117 (new) |
| 0200 | reviewed, no rule here: the host-process package for the test suites; engineering process |
| 0202 `infinity-cube` is the one command and the one server | reviewed, no rule here: no UI rule names `pnpm cube` and no sentence in `packages/*/src` shows it → ST |
| 0203 the suite in Chromium and WebKit, a desktop smoke test on current release runners, the floors kept | → UI-110 (amended: the run on the oldest systems is no longer asked for, and the macOS smoke test is **built**) |
| 0204 | reviewed, no rule here: intake refuses NUL → ST. A Title holding NUL kept open with its reason → UI-50, already on main |
| 0205 Open and Close stay available during an edit and a Save; Save never Opens; the two refusals stay apart; a Map authored in place withdraws the canvas around it | → UI-31, UI-54 to UI-56, UI-59, UI-109 |
| 0163 (proposed until 23 December 2026, now accepted) the question a closing window asks after ten seconds, its answers, default and Escape | reviewed, no rule here: ST-122 owns the whole question; this doc's "Not here" table now points to it |
| 0064, 0070, 0084, 0095, 0114, 0118, 0122, 0124, 0139, 0142, 0149, 0155, 0156, 0157, 0158, 0160, 0162, 0169, 0171 and 0174, amended status blocks | each gained only `Refined by` links; no decision of theirs changed. The refinements that reach this doc are in the rows above: 0178 and 0192 on 0064, 0195 on 0070 and 0114, 0203 on 0157, 0181, 0188 and 0189 on 0171 |
| Issues [#630](https://github.com/tobyhede/infinity-cube/issues/630) and [#792](https://github.com/tobyhede/infinity-cube/issues/792), [#639](https://github.com/tobyhede/infinity-cube/issues/639) | tracking links added to UI-18, and to UI-43 and UI-95, beside the local citations |
| Test titles that no longer exist | replaced in UI-10, UI-31 and UI-67 with the tests that now hold the rule |
