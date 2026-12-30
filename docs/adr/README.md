# Accepted decisions

Every accepted ADR, one line each. The line states what the decision **binds** —
the thing that must change if the decision is reversed. It is not a summary of
the document.

**ADRs are binding and append-only.** A new decision, or a change to what an
accepted ADR decides, is a new ADR. The seven
[requirements documents](../requirements/README.md) restate the accepted ADRs in
current words as a snapshot, and
[`snapshot.lock.json`](../requirements/snapshot.lock.json) records which ADRs
they restate. Read the owning requirements document first; then read any ADR
that `python3 scripts/adr_snapshot.py check` lists as pending, which binds where
the two differ if it is accepted; a proposed ADR binds nothing. A requirement that disagrees with an accepted ADR is a defect in the
requirement. Open an ADR when you need the full argument, a rejected
alternative or the history, or when you are about to change what it binds.

- A retired decision moves to [`superseded/`](superseded/). It stays readable,
  and a live ADR that points at one still resolves. It is history, not a rule.
- [ADR 0016](0016-every-entity-carries-a-durable-uuid-beside-its-authored-id.md)
  is the one rejected decision. It is kept because its argument will be made
  again.
- An ADR binds structure. A test binds behaviour. `CONTEXT.md` binds words. Where
  an ADR body describes an arrangement of controls, the tests and `CONTEXT.md`
  are what hold, not the prose.
- The product guides the requirements replaced are kept, as history, under
  [`archive/agent-guides/`](archive/agent-guides/).

**The lines below keep the vocabulary of the ADR they describe**, so an older
line names an entity by a word `CONTEXT.md` has since retired. Read them in
current words:

| Written | Read as |
| --- | --- |
| Card, Thing | Resource |
| Layout, Diagram | Map |
| View | a Map as drawn on the canvas, which is not a domain entity |
| Alias, Reference Thing | Reference Resource |

`CONTEXT.md`'s _Avoid_ entries name the ADR that retired Card, Thing, Layout
and Diagram.

`test/unit/adr-status-blocks.test.ts` holds the status blocks to their
convention: one-word `Status:`, reciprocal `Refines`/`Refined by` and
`Supersedes`/`Superseded by`, one superseder per ADR, and a superseded ADR filed
under `superseded/`.


## Domain model and intake

The current statement of these decisions is [Space and Resources](../requirements/space-and-resources.md).

| ADR | Binds |
| --- | --- |
| [0085](0085-thing-and-diagram-are-the-first-public-names-for-card-and-layout.md) | A Card is a Thing and a Layout is a Diagram. `LayoutStrategy` keeps its name. |
| [0164](0164-talk-is-retired-and-a-person-is-shown-a-space.md) | "Talk" names nothing: what a person is shown is a Space, a desktop window on a folder is a Space window, source and requirements say Aggregate for the directory and its run, and what is presented is a presented Graph. |
| [0101](0101-map-and-resource-are-the-first-public-names-for-diagram-and-thing.md) | A Resource is a Thing and a Map is a Diagram, renamed exactly. Space, Resource, Graph and Map are the four nouns. |
| [0001](0001-recursive-spaces.md) | A Card may hold another Space, so Spaces nest. |
| [0004](0004-cards-are-the-graph.md) | Cards are the graph. Nothing sits between a Card and its position. |
| [0007](0007-routes-are-the-only-structure.md) | Cards and Graphs are the only structure. There are no separately authored edges. |
| [0010](0010-space-is-the-root-loaded-by-loadspace.md) | `loadSpace` is the one intake, and the root value is a Space. 0156 makes it the one intake of its runtime. |
| [0156](0156-each-runtime-has-one-intake-held-to-one-conformance-suite.md) | Each runtime has exactly one intake: TypeScript keeps `loadSpace`, Rust has one pure `intake` crate, and one conformance corpus holds the two to the same kind of refusal and where it is, not the same words (refines 0010). |
| [0159](0159-the-two-intakes-report-one-refusal-for-one-input-order-and-repeated-ids.md) | A Resource id a Space repeats is refused alone, located at the file Export writes for it, with nothing judged against either copy; the cross-Space cycle walk orders Resources by Title, then id, by code unit; a commit's candidate aggregate is judged ascending by Space id. |
| [0142](0142-a-resource-plugin-owns-everything-inside-its-rect.md) | A Resource plugin owns everything inside its rect and reaches the application only through the one Resource API, bundled or not; the canvas owns position, size and Edges; a plugin keeps Resource content and Map content, and Open, Closed and Shape are Map content; a plugin may declare its outline and the canvas draws the border and ring on it; a Resource of a kind with no plugin is drawn by the default plugin (supersedes 0137; refines 0020, 0051, 0056, 0064, 0070, 0079, 0084, 0093, 0106, 0113, 0114, 0118, 0119, 0120, 0121, 0122, 0123, 0125, 0128, 0134, 0135, 0139). One Resource structure everywhere, and every file a Resource uses is a content-named asset, abandoning the Markdown file beside a Resource file. |
| [0158](0158-a-mermaid-resource-draws-its-diagram-with-mermaid-inside-its-plugin.md) | A Mermaid Resource (`mermaid`) is the Markdown Resource in every way but what it draws: its source is an asset stored as `text/vnd.mermaid` (`.mmd`), and its plugin draws it with the Mermaid library, fetched on first draw at the `strict` security level, inserting the sanitised SVG; the Resource API gains no diagram renderer (refines 0142). |
| [0020](0020-a-card-is-a-markdown-file-with-frontmatter.md) | A Card is one Markdown file. The directory is the inventory. (0128: a Resource file is JSON, with a Markdown Resource's content in a sidecar.) |
| [0127](0127-resource-file-frontmatter-is-strict-and-a-missing-kind-is-ur.md) | Resource file frontmatter refuses a key no kind declares, at file intake only; a file with no `kind` is an Ur Resource, and one with a body is refused naming `kind: markdown` (refines 0020; 0128 reverses the missing-kind default). |
| [0128](0128-every-resource-kind-is-a-module-and-a-resource-file-is-json.md) | Every kind, Ur, Reference and Space included, is a module and the domain names none; a Resource is `{ id, title, kind, content }` everywhere, a Resource file is JSON, with a Markdown body as a sidecar, `kind` is required, and the core enforces aggregate rules from references modules declare (refines 0020, 0120, 0127). |
| [0038](0038-a-point-has-one-type.md) | `LayoutPosition` is the one representation of a point. |
| [0051](0051-card-kinds-own-everything-beyond-the-title.md) | A Card kind owns everything past the Title. |
| [0125](0125-the-resource-has-no-front.md) | A Resource on a Map is drawn Closed or Open, and nothing is its front; a kind's operations are `KindOperations` (refines 0051). |
| [0083](0083-a-card-title-is-title-lines.md) | A Card Title is one or more Title Lines, and the first line is the Card's name. A sentence quotes it by its short Title (0151). |
| [0151](0151-a-sentence-quotes-a-title-by-its-short-title.md) | A sentence that quotes a Title (a question, a notice, an Edge label and its accessible name) uses the short Title, the first line plus "…" when more follow; controls, rows and chrome use the first line alone (refines 0083). |
| [0009](0009-alias-resolution-is-lazy-and-single-hop.md) | An Alias resolves lazily and in one hop. |
| [0039](0039-an-alias-delegates-content-authoring-to-its-target.md) | An Alias gives content authoring to its Target. |
| [0046](0046-an-occurrence-authors-its-own-title-and-target.md) | An occurrence authors its own Title and Target in the pane that opens it. |
| [0070](0070-an-open-alias-shows-immutable-target-content-read-only.md) | An Alias keeps its Target for life and shows that content read-only. Since 0142 the Target's plugin draws it, with the Reference's own Title. |
| [0092](0092-reference-thing-is-the-first-public-name-for-alias.md) | A Reference Thing is the first-public name for Alias. Alias is retired. |
| [0068](0068-a-space-card-shows-a-space-view.md) | A Space Card shows another Space through the selection it carries; ADR 0079 makes that selection a Layout. |
| [0074](0074-space-card-references-own-the-target-space.md) | The Space Cards referencing a Space own its lifetime. Deleting the last one deletes the Space. 0153 asks before Remove from Map only when Edges would go. |
| [0153](0153-remove-from-map-asks-first-only-when-edges-would-go.md) | Remove from Map asks first only when it would delete Edges, naming the Graphs that lose them, and otherwise removes at once (refines 0074). |
| [0144](0144-a-space-row-frames-its-space-with-a-new-space-resource.md) | A Resources list Space row authors a new Space Resource and never reuses one; it is withheld while the list holds a Space Resource framing that Space placed on no Map (refines 0068, 0074). |
| [0076](0076-multi-space-edits-coordinate-per-space-sessions-behind-space-card-lifecycle.md) | Multi-Space edits coordinate per-Space sessions behind the Space Card lifecycle. |
| [0097](0097-a-multi-space-edit-is-judged-against-what-it-commits.md) | A multi-Space Edit is derived and judged with `decideCommit` against the stored Spaces plus its participants' working Spaces. |
| [0099](0099-the-barrier-waits-only-for-commits-in-flight.md) | The coordination barrier pauses, then awaits only in-flight commits; one recovery rule covers both deletion cascades, reading stored and working state. |
| [0106](0106-an-image-resource-owns-a-url-not-bytes.md) | An Image Resource owns a URL, not bytes. The host stores images at `/images/<sha256>`, named for what they are and outside the aggregate. The repo-state rule is deliberately waived for the picture. 0150 stops measuring its natural size. |
| [0107](0107-the-host-stores-svg-and-serves-every-image-sandboxed.md) | An Image Resource takes an uploaded SVG; what makes it safe is that every stored asset is served sandboxed, not that the bytes are sanitised (refines 0106). |
| [0118](0118-an-aggregate-directory-carries-stored-image-bytes.md) | An Aggregate directory carries the bytes of every stored image the aggregate references in `images/<content-id>.<ext>`; Export rewrites `images/` whole and Import admits it before storing the aggregate, on every store (amends 0106). |
| [0150](0150-an-image-s-natural-size-is-not-measured.md) | Nothing measures an image's natural size; creation and Replace write the URL alone, and `naturalSize` stays optional and unread until the next format change (refines 0106, 0126). |
| [0113](0113-every-capability-is-a-resources-and-an-ur-resource-has-no-content.md) | Every capability is a Resource's, and a kind only adds actions; Reference is the terminal exception. An Ur Resource has no content and no Edit; since 0122 it is never Open either. A self-targeting Reference Resource was rejected. Since 0142 Open and Close are a plugin's, which Image and Ur do not have. |
| [0114](0114-a-reference-resource-takes-its-targets-geometry-and-withholds-only-content-actions.md) | Map embedding and content area are decided from resolved content, so a Reference Resource takes its Target's; its kind withholds only content actions. 0122 retires the first Open Size and the per-content resize floor. Since 0142 a Reference's plugin embeds its Target, which draws the Reference's Title. |
| [0120](0120-a-kind-is-a-behaviour-and-a-media-type-is-its-contents-format.md) | A kind is a behaviour and a media type is its content's format; `kind` never holds a media type. Content kinds are modules registered at composition, built in today with namespaced ids so runtime kinds stay possible. Ur, Reference and Space stay the domain's, and a Resource with no kind is an Ur Resource (0128 makes every kind a module and requires `kind`). |
| [0121](0121-a-shape-is-a-maps-and-an-ur-resource-draws-it-open-and-closed.md) | An Ur Resource's Shape (rectangle, pill, ellipse, diamond) is stored on its Map entry, every other kind being the rectangle, optional with the rectangle as the application's default; it is drawn at the Resource's rect, Open and Closed alike. |

## Layout, View and Graph

The current statement of these decisions is [Maps and Graphs](../requirements/maps-and-graphs.md).

| ADR | Binds |
| --- | --- |
| [0002](0002-layout-view-separation.md) | A Layout and a View are different entities. |
| [0005](0005-layout-is-a-strategy.md) | A strategy arranges Cards and returns no separate arranged-result type. |
| [0014](0014-layout-is-the-authored-data-strategy-is-the-behaviour.md) | A Layout is authored data. A LayoutStrategy is behaviour. |
| [0086](0086-automatic-arrangement-is-an-edit-not-a-render-path.md) | An automatic arrangement is an Edit over a Diagram. No strategy runs at render but the positioned one. |
| [0087](0087-an-edge-attaches-to-the-anchor-that-faces-its-neighbour.md) | An Edge attaches to one of a Thing's four anchors, on the side facing its neighbour, chosen while drawing. |
| [0110](0110-an-edge-faces-across-the-larger-gap-between-two-resources.md) | The facing side is on the axis with the larger gap between the two rects, and the centre difference on that axis alone picks the direction. A self-Edge keeps its fixed loop. |
| [0100](0100-graphs-sharing-a-pair-of-things-run-in-parallel-lanes.md) | Edges joining the same two Things are drawn as parallel translated copies; the Active Graph connects on the centre with its head shape; the others run below it and stop short (their heads: ADR 0105). |
| [0103](0103-a-lane-is-offset-along-its-curve.md) | A lane is the Edge's curve offset along its normal at a constant distance, over one span of the curve per pair judged at its reach, with one cubic bridge from each end of the span to the lane's point beside its anchor, and the translate only where a pair has no span; its ends and arrowheads stay where a translate puts them and its label sits at the offset midpoint; self-Edges keep their own rule. |
| [0104](0104-an-edge-may-carry-a-title.md) | An Edge may carry an optional one-line Title, never minted, and `titleHidden: true`; its identity stays `(from, to)` within its Graph. Drawing one the Graph already holds is refused (0147). |
| [0147](0147-drawing-an-edge-the-graph-already-holds-is-refused.md) | Drawing an Edge the Graph already holds is refused (`edge-already-exists`) and draws nothing, rather than being a silent no-op (refines 0032, 0104). |
| [0105](0105-a-graphs-edges-share-one-head-shape.md) | A Graph carries one head shape (`arrow`, `vee`, `dot`, `diamond`, default `arrow`), drawn at every drawn Edge's head, including those that stop short (refines 0100); no `none`, no tail shape, no per-Edge override; the legend's line marks end in it. |
| [0143](0143-lanes-are-laid-out-from-the-centre-out.md) | Each direction of a pair ranks the Active Graph's Edge first, then Graph order; the first runs anchor to anchor and each further one is a tenth shorter at each end, up to three tenths. One-way pairs and loops keep ADR 0100's layout on ADR 0103's screen-fixed side; two-way pairs stack each direction on its own left of travel, and an Active Graph running both ways is one line with a head at each end. Lanes run 12 apart beside the Active Graph's Edge and 8 elsewhere, and while a Graph is active the others are hairlines with small heads (refines 0100, 0103, 0105). |
| [0040](0040-layouts-own-card-membership-and-routes.md) | A Layout owns its Card membership and its Graphs. |
| [0108](0108-graph-identity-is-unique-within-the-space.md) | A Graph id is unique across its Space, although one Map owns the Graph. Lookup, the Graph URL and render keys resolve it without a Map. |
| [0079](0079-v1-exposes-only-layouts-and-first-open-initializes-one.md) | An authored Layout is the only selectable and addressable canvas context, and first working load initializes one. |
| [0080](0080-new-spaces-start-complete-and-layoutless-stored-spaces-are-repaired.md) | New Spaces persist their first Card in a complete Layout; first working load repairs stored layoutless Spaces without placing their Cards. |
| [0015](0015-a-space-may-have-no-routes.md) | A Space may hold no Graph. It then cannot present. |
| [0003](0003-routes-may-conflict.md) | Graphs are independent, and their orders may disagree. |
| [0032](0032-routes-may-contain-cycles.md) | A Graph may contain a cycle. (0147 refuses drawing an Edge the Graph already holds.) |
| [0041](0041-graph-is-the-first-public-name-for-route.md) | Graph is the first-public name for Route. (0146 makes switching Graphs an Edit; 0148 gives the canvas no Traversal history.) |
| [0116](0116-only-an-edit-on-the-canvas-moves-where-a-space-opens.md) | Only an Edit through the canvas's Map records it as `defaultMap` and writes its Active Graph; an Edit through a drawn Map leaves both alone, except that Add Graph still activates its new Graph. |

## Editing and persistence

The current statement of these decisions is [Editing](../requirements/editing.md) for Edits, outcomes and coordination, and [Storage and hosts](../requirements/storage.md) for repositories, formats, Import, Export, Running and Mounting.

| ADR | Binds |
| --- | --- |
| [0035](0035-space-authoring-owns-the-edit-lifecycle.md) | Space Authoring owns the full Edit lifecycle. |
| [0042](0042-interaction-drafts-stay-local-and-space-replacement-invalidates-them.md) | An interaction draft stays local, and a Space replacement discards it. 0154 makes a permanent rejection a dialog that takes focus. |
| [0154](0154-a-permanent-rejection-is-a-dialog-that-takes-focus.md) | A permanent rejection, and a refused save, is an announced dialog that takes focus until acknowledged; a retryable failure still takes none (refines 0042). |
| [0057](0057-errors-cross-seams-as-stable-identities.md) | An error crosses a seam as a stable identity, not as prose. |
| [0109](0109-nondeterminism-is-injected-once-at-composition.md) | A nondeterministic function is a required composition parameter, named at the composition root. Tests own a generator and never mock `crypto.randomUUID`. |
| [0028](0028-activating-a-route-is-not-an-edit.md) | To activate a Graph is not an Edit. (0146 makes switching Graphs an Edit.) |
| [0146](0146-switching-graphs-is-an-edit.md) | Switching Graphs on the canvas is an Edit that writes the Map's `activeGraph` and records the canvas Map as `defaultMap`; switching to the saved Active Graph is unchanged; inside an Open Space Resource it writes only that Space Resource's selection (refines 0028, 0041, 0068, 0116). |
| [0030](0030-postgres-is-the-live-write-model.md) | PostgreSQL is the live write model. Files are imported and exported. |
| [0018](0018-a-new-space-is-a-single-centered-card.md) | A new Space is one centred Card. |
| [0054](0054-the-unreleased-prototype-rolls-forward.md) | The prototype is unreleased, so a document format change rolls forward with its fixtures and adds no versioned reader. Relational schema changes still go through `migrations/app/`. |
| [0056](0056-the-repository-is-the-only-source-of-state.md) | The repository is the only source of state. Every artifact is derived. ADR 0106 excepts an Image Resource's picture; ADR 0118 narrows that to external URLs and stored images nothing references; 0142 widens it from pictures to every asset. 0152 gives the reason for a copy outside the repository. |
| [0152](0152-no-compatibility-promise-for-a-copy-outside-the-repository.md) | The format rolls forward because InfinityCube is unreleased and makes no compatibility promise for any copy outside the repository; an Aggregate directory is recovered from git or read with the build that wrote it (refines 0054, 0056). |
| [0166](0166-a-preview-build-is-not-a-release.md) | A published download is a preview build: it does not end the unreleased state, an Aggregate directory is read with the preview build that wrote it, and a preview build says it is one on its download page and in its version (refines 0152). |
| [0077](0077-the-meta-space-starts-from-one-replaceable-default-aggregate.md) | The Meta Space starts from one deterministic, editable aggregate. The CLI hard reset that restores it is not built, and its ticket (`.scratch/v1-release/issues/16`) is closed; today `pnpm hyper import <dir> --dangerous-replace` (ADR 0094, spelled by ADR 0124) replaces the aggregate from a directory. |
| [0078](0078-the-server-side-repository-owns-meta-lifecycle.md) | The server-side repository owns Meta lifecycle; its browser seam does not expose lifecycle administration. |
| [0094](0094-dangerous-truncate-replaces-whatever-is-stored.md) | `--dangerous-replace` (ADR 0124's spelling) replaces whatever is stored, valid or not, still authorized by the Meta identity it read. |
| [0095](0095-sql-databases-share-one-space-repository.md) | PostgreSQL and SQLite share one Space repository and differ only through a small `SqlStore`; revisions are decimal TEXT on both. |
| [0096](0096-the-aggregate-lifecycle-decision-stays-inside-each-repository.md) | Initialization and replacement decide their outcome inside each repository; there is no pure lifecycle decision beside `decideCommit`. |
| [0088](0088-aggregate-names-the-meta-rooted-collection.md) | Aggregate names the complete Meta-rooted collection of Spaces. One Space plus its Things is a snapshot. |
| [0098](0098-a-commit-outcome-is-named-once-on-both-sides-of-the-seam.md) | `CommitOutcome` is shared by both commit seams, its status codes are one table, and the identity rule is the store's alone. |
| [0119](0119-export-writes-in-place-and-git-answers-for-a-partial-write.md) | Every Export writes the Aggregate directory in place: only the files Import reads, each changed one replaced by a per-file rename and the rest untouched; the directory is never moved, and git, not Hyper, answers for a write that fails part-way (refines 0030, 0117, 0118). |
| [0117](0117-running-serves-an-aggregate-directory-as-the-durable-copy.md) | Running an Aggregate directory (`pnpm hyper run <dir>`, ADR 0124) makes the directory the durable copy and discards the memory store, and git answers for history, undo and concurrent writers. Edits are Exported after a quiet period and on stop; a crash before that write loses them. |
| [0162](0162-every-host-locks-the-directory-it-runs.md) | Every host that runs an Aggregate directory holds SQLite's exclusive lock on its `.infinity-cube.lock` from before Import until its last write, through `node:sqlite` in Node and `rusqlite` in Rust, so a second run in either runtime is refused with the kind `locked`; the file is never deleted, and `mcp`, `check`, `init`, `import` and `export` take no lock (refines 0117). |
| [0163](0163-a-closing-talk-waits-ten-seconds-then-asks.md) | A closing folder-backed Space waits for its last write and asks after ten seconds. Keeping the window open and waiting is the default. |
| [0194](0194-the-directory-mcp-server-is-one-contract-in-both-runtimes-and-its-words-name-no-command.md) | `pnpm cube mcp` and `infinity-cube mcp` serve the same tool names, input schemas and answers, held by one scripted session, `conformance/mcp/session.json`; a refusal carries its kind and path as structured content; the instructions and tool descriptions name no command; a `<dir>` that is a symbolic link is refused at startup, by its last segment only; a lone surrogate in a request is answered by both and written as U+FFFD, the one difference kept, in what an answer repeats. |
| [0124](0124-one-hyper-cli.md) | Every command is a verb of one CLI, `pnpm hyper`: `init` makes a new Aggregate directory, `run` serves an existing one and refuses a missing or empty one, and `import`/`export` choose a database with `--store`; replacing is `--dangerous-replace` (refines 0078, 0117). |
| [0202](0202-infinity-cube-is-the-one-command-and-the-one-server.md) | `infinity-cube`, the Rust binary, is the one CLI and the one server: `pnpm cube`, the Node hosts and the Prisma Next contract are removed, `import` and `export` require `--store`, TypeScript keeps only what a mounted page runs (its intake, memory store and Fetch application), and the recorded conformance answers are held by the Rust host alone (refines 0124, 0155, 0156, 0162, 0174, 0194, 0200). |
| [0155](0155-a-rust-host-replaces-every-server-side-host-and-tauri-is-the-desktop-shell.md) | The desktop application is a Tauri shell, first on a Node sidecar and then on a Rust host that replaces every server-side host in stages behind one storage trait, serving the HTTP contract unchanged on the wire (refines 0030, 0034, 0095, 0117, 0119, 0124). |
| [0165](0165-prisma-next-and-sqlx-apply-one-schema-history-in-two-encodings.md) | Until PostgreSQL moves to Rust, the schema history is kept in two encodings: Prisma Next applies its own never-rewritten packages and `sqlx` applies one plain-SQL file per package under `migrations-sql/`, held to the same statements and the same schema by tests (refines 0155). |
| [0167](0167-the-desktop-application-opens-from-native-menus-and-creates-a-space-it-is-asked-for.md) | The desktop application has no home window (0171 adds a Start window for when no Space is open) and opens folders from native menus, with the platform's accelerators outside the page's no-modifier rule and ADR 0138's keymap; it creates a Space in a folder only when asked, from File › New Space… or the offer for a missing or empty folder, while `run` still refuses one (refines 0124, 0138, 0155, 0164). |
| [0168](0168-the-desktop-application-carries-each-platforms-standard-menus-and-opens-its-help-in-the-browser.md) | The desktop application carries each platform's standard menus (Help, About, View, Close Window, Check for Updates…), no Edit menu on Linux and Windows, and opens its help at fixed addresses in the system browser from the shell, never in a window or for a page; one update check runs at a time (refines 0167). |
| [0169](0169-a-preview-build-is-a-normal-github-release-and-the-updater-reads-the-latest.md) | A preview build is published as a normal GitHub release marked latest, not a pre-release, and the desktop updater reads `releases/latest/download/latest.json`; no standing release or copy workflow holds the manifest (refines 0155, 0166). |
| [0171](0171-the-desktop-application-opens-to-a-start-window-and-reopens-recent-spaces.md) | The desktop application has a Start window (New Space as a name-and-location form whose name is the Title, Open Folder…, recent Spaces) shown when nothing else opens and for File › New Space…; it refuses a name that is not one folder name; it reopens the Spaces open when its last quit began, and Recent is a separate history of Spaces opened, both kept in its data directory; on macOS it runs on with no window, and elsewhere ends, when its last window (Space or Start) closes (refines 0167, adding the Start window to its windows). |
| [0172](0172-the-desktop-shells-own-pages-are-a-second-build-of-the-browser-application.md) | The desktop shell's own pages (the Start window, and the close question until it is rebuilt) are a second Vite build of `packages/app`, `dist-desktop-shell`, which is `frontendDist`; it is apart from `dist`, which the host serves to Space windows, and every build of the shell builds both first (refines 0155). |
| [0174](0174-sqlx-is-the-only-migrator-once-postgresql-moves-to-rust.md) | From rust-host 16, `sqlx` is the only migrator for PostgreSQL and SQLite, run by `infinity-cube migrate --store`; the Prisma Next migration packages are deleted, no database Prisma Next migrated is adopted, and `prisma-next db verify --schema-only` holds the TypeScript contract to the migrated schema (refines 0155, 0165). |
| [0176](0176-the-rust-sqlite-repository-keeps-four-answers-the-typescript-one-does-not-give.md) | The Rust SQLite repository keeps four answers the frozen TypeScript one does not give: a commit's answer does not depend on the order of its changes, a write waits out the busy timeout against another process's reserved lock, `load_space` over a Space failing intake is an invariant failure, and `list_spaces` lists a broken Space beside the others (refines 0095, 0155). |
| [0179](0179-the-rust-toolchain-pin-follows-current-stable.md) | The Rust toolchain pin follows current stable, with one minor release of grace and a weekly check outside the merge gate (refines 0155). |
| [0177](0177-the-rust-postgresql-store-mirrors-the-typescript-lock-protocol.md) | The Rust PostgreSQL store mirrors the TypeScript protocol: no process serialisation, the advisory key `(1213812818, 1)` exclusive for aggregate work and shared for the fast path, READ COMMITTED locking transactions and REPEATABLE READ READ ONLY multi-statement reads, unbounded lock waits as a recorded risk, the TypeScript SQLSTATE allowlist as Unreachable and `42P01` as an Invariant failure, `DATABASE_URL` read once from the environment then the nearest `.env`, `sslmode` read as `pg` reads it, and operations that run to completion when their request is dropped (refines 0174). |
| [0183](0183-the-rust-postgresql-stores-unlocked-writes-run-read-committed.md) | The Rust PostgreSQL store explicitly runs unlocked writes at READ COMMITTED so a write can wait on a concurrent writer and then proceed (refines 0177). |
| [0180](0180-a-resource-id-is-written-in-lower-case.md) | A Resource's own id is a UUID written in lower case: intake refuses one with an upper-case letter in both runtimes, in a Resource file and in a committed snapshot, so every store answers the same commit alike; references, Space, Map and Graph ids and the published id schema are unchanged. |
| [0181](0181-the-desktop-application-opens-a-space-window-on-a-sqlite-file-or-a-postgresql-database.md) | The desktop application opens a Space window on a folder, a SQLite file or a PostgreSQL database named by a URL, but not on a hosted InfinityCube; a database window has no Import, Export or lock, and the shell migrates nothing, creates no SQLite file, reads no `DATABASE_URL` and stores no password; each kind keys its own origin by a hash naming nothing of it, and closing waits only for changes still being answered. |
| [0185](0185-mise-pins-node-and-pnpm.md) | Mise pins Node and pnpm for contributors and CI. Rust keeps its own toolchain file. |
| [0186](0186-the-macos-installer-replaces-only-the-selected-copy.md) | The macOS installer defaults to `~/Applications` and replaces only the selected copy. If that copy is running, the user must quit it and retry. |
| [0187](0187-the-desktop-installer-follows-successful-builds-from-main.md) | The desktop installer follows successful builds from main by commit. A version pin selects a tagged release (refines 0169). |
| [0188](0188-a-new-spaces-folder-is-its-name-made-url-friendly.md) | New Space writes `<location>/<folder name>`, the name in lower case with letters and digits kept and other runs made one `-`, its Meta Space titled with the name as typed; a name with no letter or digit, or a folder name Windows reserves, is refused, and a collision is decided on the folder name and refused (refines 0171). |
| [0189](0189-recent-records-explicit-opens-and-quit-records-open-spaces.md) | Recent records explicit opens. Quit records the open Spaces, and launch reports every skipped Space. |
| [0190](0190-an-asset-file-name-carries-a-slug-of-its-resources-title.md) | An asset file in an Aggregate directory is `<slug>.<hash>.<ext>`, the slug its referring Resources' shared slug, using ADR 0188's folder-name rule with the mark handling, lower-casing and NFC of proposed ADR 0201, capped at 64 UTF-8 bytes, else `<hash>.<ext>`; Export works the name out on every write, Import reads both forms, checks the hash and ignores the slug, and accepts several files of one hash that share an extension; only the Rust host writes it, and both intakes read it first (refines 0118, 0142). |
| [0130](0130-mounting-reads-an-aggregate-from-github-into-a-read-only-page.md) | Mounting reads a complete aggregate from a public GitHub location (`github:owner/repo@ref/path`, resolved to a commit) into a store inside a static page, which answers its own API. An unknown product URL is answered by the application rather than a 404. Its read-only session is replaced by 0131: a mounted session edits in memory. |
| [0131](0131-a-mounted-talk-is-editable-in-memory.md) | A mounted session authors as any session does, committing to the page's memory store; Edits are lost on reload, the Dock marks that, no browser storage keeps them and nothing writes to GitHub (refines 0130). |
| [0132](0132-a-mounted-talk-keeps-its-edits-in-the-browser.md) | A mounted Aggregate's in-page store is an IndexedDB `SpaceRepository` in `@project/aggregate`, held to the shared contract and scoped by resolved repository, directory and commit; the Aggregate opens as committed until edited, and Discard local edits remounts from GitHub (refines 0130, 0131). |
| [0133](0133-the-aggregate-reader-pulls-from-a-source.md) | The aggregate reader pulls from a source that lists one directory and reads one file, and decides itself what to list and read, how many reads run at once, and how every refusal is worded, so the CLI and a mount refuse a directory in the same words (refines 0130). |
| [0134](0134-a-path-hyper-owns-is-never-a-symbolic-link.md) | A source lists a symbolic link as a link, and the reader refuses one at any path Hyper owns, so a directory that imports is one Export can write back; a link Hyper does not own is the author's (refines 0119, 0133). |
| [0160](0160-json-text-holds-no-lone-surrogate-in-either-runtime.md) | JSON text escaping a lone UTF-16 surrogate is not JSON in either runtime: Import refuses the file `invalid-json` and a commit body is 400 "Malformed JSON in request body"; the Rust runtime's 512-level nesting limit stays a written-down difference. |
| [0204](0204-intake-refuses-nul-in-json-strings.md) | Intake refuses NUL in JSON keys and values before any store writes them. |
| [0135](0135-a-resource-is-drawn-in-the-colour-of-its-graph.md) | A Resource is drawn in the colour of the Active Graph when that Graph's Edges reach it; otherwise it recedes to half strength over a solid face, bordered in the colour of the first Graph it is in, and nothing recedes while the Active Graph has no Edges (refines 0041). |
| [0139](0139-a-selected-resource-is-ringed-in-its-own-border-colour.md) | A selected Resource is ringed in its own border colour, a Graph's or ink, in every theme, so no colour is reserved for selection. Refines 0135. |
| [0197](0197-a-map-entry-keeps-the-resources-border.md) | A Map entry may override the default Resource border. Selection keeps a visible ring even when the author hides the border (refines 0139 and 0142). |
| [0136](0136-an-aggregate-directory-is-rooted-at-aggregate-json.md) | An Aggregate directory's root file is `aggregate.json`, named for the concept rather than the product, with no fallback to the earlier name; a single Space directory stays refusable by name because `space.json` is not reused at the root (refines 0117, 0119, 0130, 0133, 0134). |

## HTTP

The current statement of these decisions is [Storage and hosts](../requirements/storage.md) for the HTTP host and [Navigation](../requirements/navigation.md) for product URLs.

| ADR | Binds |
| --- | --- |
| [0034](0034-the-http-application-is-fetch-native.md) | The HTTP application is Fetch-native. |
| [0069](0069-entities-have-durable-web-addresses.md) | Every Space, Card, Graph and Layout has a durable URL built from its Id (ADR 0079 makes the addressable canvas context a Layout). |
| [0111](0111-presentation-stays-within-one-space-until-cross-space-edges-are-decided.md) | A presentation URL names Space, Map, Graph and Resource only. The cross-Space query value waits for cross-Space Edges to be decided. |
| [0081](0081-navigation-answers-its-own-address-and-never-learns-what-a-url-is.md) | Navigation answers its own address. Deciding what URL that address deserves stays in `app`. |
| [0161](0161-both-hosts-refuse-a-cross-site-change.md) | Both hosts refuse a change to the Space API or asset store, before its body is read, when `Sec-Fetch-Site` names another site or, failing it, an `Origin` is not the `Host` the request names (`null` included): 403 `forbidden` in both runtimes; a request naming neither is served, and the memory store's asset count stays uncapped. |

## Canvas and camera

The current statement of these decisions is [Rendering](../requirements/rendering.md) for the canvas, camera and handles, and [Navigation](../requirements/navigation.md) for presenting.

| ADR | Binds |
| --- | --- |
| [0024](0024-presenting-is-traversing-a-route.md) | To present is to traverse a Graph. There is no deck. |
| [0148](0148-graph-navigation-on-the-canvas-keeps-no-history.md) | Graph navigation on the canvas moves to an Active Graph neighbour in the arrow's direction, along an Edge either way, and keeps no Traversal history; that history is presenting's alone (refines 0041). |
| [0043](0043-a-camera-command-is-issued-never-awaited.md) | A camera command is issued and never awaited. |
| [0123](0123-presenting-draws-on-its-own-stage-not-on-the-canvas.md) | Presenting draws the Active Resource on its own Stage over an inert canvas, by kind and never by placement, size, Shape or Open. The Stage offers no authoring (supersedes 0027 and 0044). |
| [0129](0129-presentation-notes-are-a-graph-found-by-its-title.md) | A presentation's notes are Resources linked by a Presentation Notes Graph on the same Map, found by its title (the presented Graph's title plus "Presentation Notes", "Notes" or "Presentation …", or a marker alone) and read in a Notes window that follows the presenting window (refines 0123). |
| [0140](0140-a-presented-space-resource-draws-its-map.md) | A presented Space Resource draws the Map and Graph it selects, whole, fitted and inert, by the same Map surface as its embedding on the canvas (refines 0123). |
| [0033](0033-route-authoring-uses-spatial-route-coloured-handles.md) | Graph authoring uses spatial handles coloured as the active Graph. |
| [0090](0090-seeking-handles-reveal-by-proximity-and-eligibility.md) | Seeking-end authoring handles reveal only on Things near the pointer that `edgeEligibility` would accept. |
| [0091](0091-context-deletion-relocates-every-space-thing.md) | Deleting a Diagram or Graph atomically relocates every Space Thing that selected it. |
| [0112](0112-a-map-behaves-the-same-wherever-it-is-drawn.md) | A Map drawn inside an Open Space Resource is a Map: its own Space's composition, one Map and Graph, one policy (authoring, inert, read-only). Every other difference from the canvas is recorded or a defect (refines 0068). |
| [0126](0126-an-image-replacement-is-the-application-s-exclusive-operation-wherever-it-runs.md) | While any composed Space replaces an image, every Space withdraws authoring and navigation; the target stays mounted (refines 0112). |

## UI foundation

The current statement of these decisions is [UI](../requirements/ui.md), with Open content and size in [Rendering](../requirements/rendering.md) and [Maps and Graphs](../requirements/maps-and-graphs.md).

| ADR | Binds |
| --- | --- |
| [0047](0047-a-shadcn-component-is-the-default-and-a-hand-roll-is-a-deviation.md) | A shadcn component is the default. A hand-roll is a recorded deviation. |
| [0050](0050-base-ui-and-lucide-are-the-ui-foundation.md) | Base UI and Lucide are the UI foundation. Do not mix Radix and Base UI. |
| [0052](0052-stable-ladle-stories-are-production-parity-evidence.md) | A stable Ladle story is production-parity evidence and owes two tests. |
| [0063](0063-markdown-source-editing-uses-codemirror-behind-a-hyper-owned-component.md) | CodeMirror sits behind one component that `@project/ui` owns. |
| [0067](0067-ui-owns-the-markdown-editor-lazy-boundary.md) | `@project/ui` owns the lazy split point that loads that editor. |
| [0082](0082-the-space-command-surface-is-bound-by-what-it-owes-not-where-it-sits.md) | The Space command surface is bound by what it owes and takes no canvas space. Its shape is not an ADR question. |
| [0048](0048-escape-and-commit-are-decided-by-the-surface-not-the-field.md) | The surface decides Escape and commit. The field does not. |
| [0036](0036-a-card-selects-on-click-and-no-click-opens-it.md) | A Card selects on a click. No click opens it. |
| [0064](0064-opening-a-card-expands-it-in-place.md) | To open a Card is a Layout-owned Edit that draws its content in place; since 0122 it changes no size. |
| [0065](0065-a-card-title-edits-on-one-activation.md) | A Card Title edits on one activation. |
| [0089](0089-creating-a-thing-completes-on-activation.md) | Creating a Thing completes on activation. A Target comes from context, never from a pane. |
| [0073](0073-a-card-rail-is-a-toolbar.md) | A Card rail is one `role="toolbar"` with roving tabindex. |
| [0102](0102-a-resources-commands-float-in-react-flows-node-toolbar.md) | A Resource's commands float in React Flow's `NodeToolbar`, drawn while the Resource is the one selected or an edit is running, at the Dock's size. |
| [0138](0138-a-shortcut-is-a-key-bound-to-a-named-command.md) | Every key performs a named command through one dispatcher, whose defaults are code; a reader's remaps and the WCAG 2.1.4 switch are overrides kept in that browser's `localStorage`. |
| [0084](0084-displacement-is-applied-by-the-edit-that-causes-it.md) | The Edit that changes a size moves its neighbours once. Nothing is derived at render. Since 0122 only Resize does, and since 0142 an applied size hint too. |
| [0093](0093-a-thing-makes-room-on-one-axis-once-clear-of-the-collapsed-subject.md) | A Thing makes room on one axis, `x` first, once clear of the subject's rect; 0122 measures that rect at the size before the Resize, as an applied size hint does since 0142. |
| [0122](0122-a-resources-size-is-independent-of-open.md) | A Resource's size is its Map entry's, optional with the Closed Size as default and as every kind's floor; only Resize changes it and only Resize displaces. Open changes what is drawn, never a rect, and an Ur Resource offers none. Supersedes 0066. Since 0142 a plugin's Open may carry a size hint, which the canvas applies with a Resize's floor and displacement in that Edit, or ignores. 0149 clips Open content that does not fit rather than scrolling or fitting it, though a picture still scales down to its rect. |
| [0149](0149-open-content-is-clipped-on-the-canvas.md) | Open content that does not fit its rect is clipped on the canvas: Markdown does not scroll there, and a drawn Map with no framing is placed at authored scale, not fitted; presenting still scrolls Markdown (refines 0122). |
| [0173](0173-shift-at-resize-start-keeps-the-resources-proportions.md) | Shift held at Resize start preserves the current Map rect’s starting ratio for the whole drag, with a fixed top-left and both Closed Size floors; the gesture commits one Resize Edit on release (refines 0122). |
| [0178](0178-opening-keeps-a-resources-size-and-an-in-place-editor-draws-at-an-edit-size-the-map-stores.md) | Opening and Closing never change a size and send no size hint; a plugin that edits in place opts in on its Claim, and the canvas then draws the Resource at the Edit size the Map entry stores as `editSize` (else the larger of a size hint and `size`), capped at the visible canvas, with neighbours displaced only while it is drawn, and a resize writes `editSize`; Edit no longer commits Open, and editing is not stored (refines 0064, 0084, 0122, 0142, 0158). Since 0192 the opt-in, Edit size, cap, keep-in-view pan, displacement and resize write are retired; the Opening and Edit rules stand. |
| [0191](0191-a-mermaid-resource-shows-its-whole-diagram.md) | An Open Mermaid Resource's diagram is scaled to fit the room below its Title, keeping its proportions, on the canvas and inside a Reference Resource, and again on every Resize, which writes no other Edit; where the room has no height of its own it is scaled to its width. A Mermaid Resource is created Open, its Map entry storing `{ open: true }` through the plugin's declared `created` Map content, and draws its empty note offering Edit; Save leaves it Open, committing Open after the source where it was Closed, while Cancel and `Escape` leave it as it was. Markdown stays clipped; ADR 0192 moves both kinds' source editing into the Editor Drawer (refines 0149, 0158, 0178). |
| [0192](0192-a-source-edit-is-drawn-in-the-editor-drawer-not-in-its-resource.md) | A Markdown or Mermaid source edit is drawn through a host editor outlet in the Editor Drawer, over the canvas, taking no layout space, for exactly as long as its one Claim; the Resource stays drawn as the Map stores it, the Edit size is no longer drawn or written (intake still accepts it), leaving the Map and Full View are held while the edit runs, and the Editor Drawer's side and width belong to the browser (supersedes 0182; refines 0064, 0142, 0178). |
| [0193](0193-the-editor-drawer-holds-several-source-edits-and-one-claim.md) | The Editor Drawer holds one or more source edits, each behind a tab, one edit included; the selected edit holds the one Claim and the rest are parked with their drafts, so the canvas stays withdrawn; Save ends the selected edit, each tab's close control ends its own and asks first where the draft changed, and Escape discards nothing (refines 0142, 0192). |
| [0195](0195-an-open-reference-can-return-to-its-targets-existing-source-edit.md) | An otherwise authorable Open Reference Resource can use Edit to return to its Target’s existing source edit. The original drawing owns the draft and Save. |
| [0196](0196-a-plugin-marks-the-claim-it-takes-for-a-source-edit.md) | A source-edited view marks the Claim it takes for a source edit with `ClaimOptions.sourceEdit`, which carries no size; the host reads only that mark to hold leaving the Map, withdraw Full View and park every edit but the selected one (refines 0192, replacing its sentence that no plugin opts in). |
| [0198](0198-the-editor-pane-shares-space-with-the-map.md) | The Editor Pane shares space with the Map while source edits are open (refines 0192 and 0193). |
| [0199](0199-open-source-edits-allow-independent-map-authoring.md) | Open source edits allow independent Map authoring while protecting selected and parked drafts (refines 0193). |
| [0205](0205-an-edit-in-the-editor-pane-is-independent-of-the-canvas.md) | An edit in the Editor Pane is independent of the canvas and authoring a Map in place depends on its drawing: Open and Close stay available on a Markdown or Mermaid Resource throughout its edit, selected or parked, and keep its draft; Save never Opens a Resource, Mermaid included; an Open Space Resource whose Map draws a source edit still cannot be Closed (refines 0178, 0191, 0192, 0199). |

## Toolchain

These are engineering decisions, restated in [Build and tooling](../agents/build-tooling.md), [Anti-slop](../agents/anti-slop.md) and [Package boundaries](../agents/architecture.md) rather than in a requirements document.

| ADR | Binds |
| --- | --- |
| [0061](0061-typescript-7-is-the-compiler-and-typescript-6-is-a-bridge.md) | `tsc` is TypeScript 7. The name `typescript` is a TypeScript 6 bridge. |
| [0062](0062-the-narrowing-assertions-we-have-are-the-most-we-will-have.md) | The narrowing assertions in the tree are a ceiling. Nothing new joins them. |
| [0071](0071-native-typed-array-codecs-set-the-platform-floor.md) | Native Typed Array codecs set the platform floor. |
| [0157](0157-webkit-joins-chromium-under-the-browser-floor.md) | WebKit is a supported engine, tested in CI beside Chromium, and the desktop application declares a minimum operating system instead of relying on an evergreen browser (refines 0071). |
| [0200](0200-one-package-holds-the-host-process-protocol-the-test-suites-drive.md) | `@project/host-process` holds the startup message, the free-port helper and the start-and-stop lifecycle that the HTTP conformance suite and the browser suites' Rust hosts both import; a suite extends the message, as conformance adds the launch secret, and keeps no copy. |
| [0203](0203-desktop-validation-runs-on-current-ci-runners.md) | Browser E2E runs in Chromium and WebKit, and desktop smoke checks use current CI runners. The declared installer floors follow codec availability (refines 0157). |

## Guidance and records

How the requirements and ADRs are kept is in [Workflow](../agents/workflow.md).

| ADR | Binds |
| --- | --- |
| [0145](0145-the-requirements-are-a-snapshot-of-the-accepted-adrs.md) | The seven requirements documents restate the accepted ADRs as a snapshot with a marker naming the commit and the highest ADR incorporated; ADRs stay binding and append-only, a requirement that disagrees with one is a defect, and accepting an ADR updates the owning requirement in the same change (supersedes 0115; refined by 0175, which replaces the marker and that same-change rule with a checked lock file). |
| [0175](0175-a-lock-file-records-which-adrs-the-requirements-restate.md) | `docs/requirements/snapshot.lock.json`, written and checked by `scripts/adr_snapshot.py`, records by hash which ADRs the requirements restate and replaces the snapshot markers; accepting an ADR edits no requirements document, and CI fails only on a mechanically wrong lock, never on a pending ADR (refines 0145). |
