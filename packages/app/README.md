# The tracked fixture and the example

`fixture/` is the complete `aggregate.json` aggregate `pnpm dev:fixture` runs a copy of, and
the one Playwright drives. It is a **test bed**, not the product demo — the
narrative demo lives in `example/` and is kept as a single Space directory.

This file sits here rather than in `fixture/`, so the fixture holds only the
files Import reads.

The fixture is Meta-rooted. `aggregate.json` names Meta; ordinary Spaces live in
sibling `<space-uuid>/` directories. Each Space is a directory: `space.json`
holding structure — `version`, `id`, `title`, `maps` and `defaultMap` —
and one JSON Resource file per resource under `resources/`. A Markdown
Resource's text is an asset in the aggregate's own `assets/`, named by its
SHA-256 (ADR 0142).

`defaultMap` is the opening canvas (ADR 0079). A selected Map draws only
the Graphs it owns. Cycle refusal is an aggregate-intake test, not an invalid
fixture. Current titles, membership and counts live in the directory and in the
tests that read it — `packages/app/test/space-files.test.ts`,
`test/unit/tracked-fixture-aggregate.test.ts`, the e2e helpers in
`e2e/graph.ts`. This file does not repeat them.

Meta holds three Maps: two disconnected collections that share no Resources —
one of them the opening canvas, with several Graphs over a shared spine and a
member no Edge reaches — and a third Map of Space Resources. That third
Map is how ordinary Spaces hang off Meta: a converging reference, depth
three, every ordinary Space reachable. Positions are **authored** (ADR 0014).

`example/` is one connected collection, so its Graphs are owned by a **single**
Map. Nothing renders it, so its positions are a plain deterministic grid.

The fixture's shape exists to exercise the behaviours the e2e suite covers:

- **Multiple graphs over a shared spine.** Several Graphs share Resources. Each
  Resource declares four shared anchors, one on each side — graph-independent
  (ADR 0087) — so overlapping Graphs stay told apart by colour.
- **Independent collections.** Two bands, no Edge between them.
- **Reference Resources on a Graph (ADR 0009).** A Reference Resource shows its Target's content under
  its own Title at a distinct position, keeping the fixture acyclic. Graphs
  themselves may contain cycles.
- **Markdown is drawn rendered (ADR 0064).** A body carries a Markdown marker so
  presenting can prove the markers are consumed rather than drawn verbatim.
- **A heading in a body is just a heading (ADR 0020).** Title and a leading
  body heading are two different resources and both are drawn once. Asserted while
  presenting.
- **Open off the selected Graph.** A Resource on the other collection still opens.
- **Scroll inside the frame (issue 05).** One body is long enough to overflow
  the 16:9 panel at a small viewport.
- **A Title on more than one line (ADR 0083).** One Title is three lines so the
  Title ladder is drawn by the Space the app and Playwright actually load.
- **A Map member no Edge reaches.** Placed on the opening Map, on none
  of its Graphs — the state Add Resource and the Resources list both author.
- **Linked Spaces.** Space Resources on Meta, with a converging reference and
  depth three, so Enter, switching and presentation have ordinary Spaces to
  reach.

Graphs here are **lines**: each non-terminal Resource has one Edge out. That is the
degenerate graph, not a separate kind (ADR 0024). Forks and merges are legal
and are covered by unit and property tests rather than here.
