# 17 — Review findings left open when the chain merged

**Status:** ready-for-human

**Blocked by:** none.

**What to build:** Close, or decide not to close, the review findings that were still open when PRs #562, #570–#577 merged on 2026-11-29. The findings on #562, #570 and #572 were checked against each PR's head by an audit of its review feedback and judged safe to merge without. The blocking ones were fixed before merge: the two in #570 (the comment on the row-gone update test, and the no-server mutant's catalogue entry) and the four on ADR 0181 in #562. Line numbers in those sections are at the heads the audits read: #570 at `ee0b02d8`, #572 at `b3c1cfec` (with #562 at `8da6b6f0`). The 15 review threads left unresolved on #573–#577 were checked against `main` at `f681841c`, after all five merged, and line numbers in their sections are at that commit.

### Code that reached `main` through #568

- [x] `crates/host/tests/commit_sequences/mod.rs`: `Expected::Behind` at revision 0 gives the current revision, so some "stale" steps are not stale (#570 thread, F1).
- [x] `crates/host/tests/commit_sequences/mod.rs`: the doc saying a sequence has "up to `steps`" steps is off by one (F2).
- [x] `crates/host/tests/commit_sequences/mod.rs`: `ORDINARY`'s doc mentions Meta, which it does not hold (F3).
- [x] `crates/host/tests/commit_sequences/mod.rs:1` cites the resolved ticket `rust-sqlite-test-coverage 07`, against `docs/agents/workflow.md:170` (F4).
- [x] `crates/host/src/memory.rs:94-96` makes a claim about the TypeScript memory backend (`MemorySpaceBackend`) and names no test that holds it (`workflow.md:159`) (F6). The same #570 thread's first point (F5) is fixed; resolve the thread with this one.
- [x] `crates/host/tests/postgres_properties.rs:1-3` carries lineage (F7).

### Ticket 13's mutation audit (#570)

- [x] `.cargo/mutants.toml:31-39` runs `--run-ignored=all` and the `commit::` library tests. Record that as a deviation from ticket 13 and why: the `commit.rs` survivors are killed only by `commit::tests` (F13).
- [x] `.scratch/mutation-testing/rust-postgresql-store.md:27,126`: the run used PostgreSQL 14.19, not Compose's `postgres:17.5` the ticket names. Re-run on 17.5 or say why 14.19 is equivalent (F14).
- [x] The same file pins cargo-mutants 27.1.0 only in prose (`:7`, `:20`, `:21`, `:27`); pin it where the command runs (F15).
- [x] `crates/host/tests/rows_support/mod.rs:143-182`: `keys_sorted` and `key_order_free` repeat `repository_contract::InKeyOrder` (F8).
- [x] `keys_by_jsonb` is a bare `bool` flag; name the two cases (F9).
- [x] `postgres_rows.rs` and `sqlite_rows.rs` duplicate each other (F10).
- [x] The `Debug` test matches the exact derived text (F11).
- [x] A `super::super::super` path (F12).

### ADR 0181 and ticket 15 (#562, #572)

- [x] ADR 0181 gives no encoding for the PostgreSQL origin key. The code percent-encodes `user@host:port/db` and tests it; the next ADR touching the origin can say so (G5).
- [ ] The origin takes parts of the URL the person left out from `PG*` environment variables, as "as the connection resolves it" allows. Decide whether that is wanted (G6).
- [x] `sslpassword` was kept in the URL the shell shows and keeps (G7). PR #583 drops it from the shown, kept and connected URLs; merge it. ADR 0181 still says `pg` where the shell uses `sqlx`, and does not name `sslpassword` among the secrets it drops; the next ADR touching the shell's secrets can say both.
- [x] `crates/host/src/sql/postgres.rs:171-246`: `connect_options` hands the URL to `PgConnectOptions::from_str` with any `sslpassword` in it, so `infinity-cube serve --store postgres` and the host's tests still pass it to `sqlx`, which does not support it and puts its value in a `tracing` warning (sqlx-postgres 0.9.1, `options/parse.rs:106`). The desktop shell drops it before it calls `connect_options` (#583). Decide whether the host should drop it too (#583 review summary).
- [x] ADR 0181's status block should record `Refines: 0155, 0163, 0171`, with the reverse links (G9). Its closing decision relies on ADR 0163, which is only proposed.
- [x] `CONTEXT.md` has no entries for "SQLite file" or "PostgreSQL database", and a bare "kind" appears at `closing.js:18`, `closing.test.tsx:72`, `database.rs:11` and ADR 0181 (#572, CodeRabbit F2, F3).
- [ ] Ticket 15's last criterion, recent entries for databases, waits on the desktop's recent history (ST-131).

### The parity audit's tickets and report, after #573–#577

Each of #573–#577 built one of the parity audit's tickets in `.scratch/rust-postgresql-parity-audit/issues/`, but the tickets and the audit's report still describe the work as open. Someone triaging `.scratch/` will pick it up again.

- [x] Ticket 01 (`01-the-ports-test-reads-every-postgresql-test-file.md:3`) says `ready-for-agent`, every box is unticked, and its Comment lists as left what #575 built: `test/unit/repository-contract-rust-ports.test.ts` now reads every `postgres*.rs` test binary and the store's module directory by pattern (`:776-779`), lists `postgres-rows-across-runtimes.test.ts` as the TypeScript half of `postgres_rows.rs` (`:553`, `:739`), and has no `pending` kind. The audit's `README.md:17` and its findings row for 01 (`:33`) say the same. Resolve the ticket and correct the README (#575 thread on the ticket).
- [x] Ticket 02 (`02-mark-the-five-unmarked-postgresql-ports.md:3`) says `ready-for-agent` with both boxes unticked. Its Comment (`:34`) and `README.md:34` put the "trims a configured DATABASE_URL" mark at `crates/cli/tests/serve_postgres.rs:155` and say `postgres_url.rs` › `trims_the_value` carries no mark; on `main` the mark is a `// Case:` line at `crates/host/tests/postgres_url.rs:73` and the other marks are at `serve_postgres.rs:154`, `:370`, `:406` and `:667`, not `:371`, `:400` and `:661`. `case-map.md:178` gives the transient-outage test at `serve_postgres.rs:403` (now `:409`) and its mark at `:400` (now `:406`), and `case-map.md:264` gives the trimmed-URL test at `:157` (now `:156`) and repeats the trim mark's old place. Resolve the ticket and correct the three files (#573 thread on `postgres_url.rs:73`).
- [x] Ticket 03 (`03-hold-the-postgresql-write-refusals-and-unlocked-write-isolation.md:3`) says `ready-for-agent`, every box is unticked, and its Comment (`:31`) says "Untouched". #577 built all four boxes: `crates/host/tests/postgres.rs` › `given_a_row_changed_outside_the_decision` › `refuses_an_update_writing_a_resource_another_space_owns` (`:1242`, A09 and A22), `crates/host/tests/postgres_concurrency.rs` › `given_an_unlocked_write_beside_another_writer` (`:1562`, A19), ADR 0183 (proposed) for unlocked writes' `READ COMMITTED`, and `postgres.rs` › `fails_an_initialization_whose_collision_is_gone_when_read_again_unclassified` (`:1181`, A24). Tick the boxes, add a Comment naming the tests, ADR 0183 and whether each test was run with its mutant applied, and set `Status:` to `ready-for-human`, with the wait on ADR 0183's acceptance written in the Comment (#577 thread on the ticket).
- [x] Ticket 04 (`04-hold-the-fast-paths-row-lock-for-update.md:3`) says `ready-for-agent` and its Comment (`:22`) says "Untouched". #574 added the test it asks for, `postgres_concurrency.rs` › `given_concurrent_commits` › `conflicts_a_single_space_edit_that_waited_on_the_row_another_holds_for_update` (`:1373`). Its second box asks that the test fail with A05 and with A04; record whether it was run against them, then resolve the ticket (#574 thread on the ticket).
- [x] Ticket 07 (`07-hold-the-meta-relocks-identity-comparison.md:3`) says `ready-for-agent`, every box is unticked, and its Comment (`:31-33`) says `given_overlapping_replacements` has no test committing a replacement between the identity read and the relock. #576 added two, `judges_a_complete_aggregate_commit_against_an_identity_a_replacement_retired_after_the_commit_read_it` (`postgres_concurrency.rs:1201`) and `conflicts_a_replacement_authorized_against_an_identity_a_replacement_retired_after_it_read_it` (`:1256`). Its third box asks that both fail with A02 applied; record whether they were run against it, then resolve the ticket (#576 thread on the ticket).
- [x] The audit's report still counts the six mutants these tickets hold as surviving test gaps: `mutants.md:14` ("16 killed, 8 survived"), its rows for A02 (`:21`), A05 (`:24`), A09 (`:28`), A19 (`:38`), A22 (`:41`) and A24 (`:43`), and its summary (`:47-50`); `claims.md` rows 9, 11, 13 and 16 (`:23`, `:25`, `:27`, `:30`, each "code only" in part); and `README.md`'s Answer (`:15`) and findings rows for 03, 04 and 07 (`:35-37`). Re-run the six mutants against `main` and record the results, or add a dated note to each file saying it describes the tree before #574–#577 and naming the tests that now hold each mutant (#574 and #576 threads).

### Code and comments from #573–#577

- [x] `crates/host/src/sql/postgres.rs:3-5`: the module doc names two isolation levels, `READ COMMITTED` for locking transactions and `REPEATABLE READ READ ONLY` for unlocked reads, and leaves out unlocked writes (`mark_exported`, `store_asset`), which `begin` (`:336-342`) runs `READ COMMITTED`. Add them, naming ADR 0183 (#577).
- [x] `crates/host/tests/postgres.rs:1181`: `fails_an_initialization_whose_collision_is_gone_when_read_again_unclassified` sits in `given_a_row_changed_outside_the_decision` (`:972`), but no row is changed: the trigger raises `23505` with no colliding row. `crates/host/src/sql.rs:1016-1017` cites it without its module. Move it to a module that names the situation, or give the full module path in the citation (#577).
- [x] `crates/host/tests/postgres_concurrency.rs:1360`: `waiting_on_a_row_lock` (`:1341`) takes any task, but its panic says "the second Edit finished without waiting for a row lock". Say "the task", or pass the description in as `polled` takes `what` (#574).

### The ports test (#575)

- [x] `test/unit/repository-contract-rust-ports.test.ts:359-360`: `TYPESCRIPT_HALF` counts a `// TypeScript half:` mark only above a bare `#[test]` or `#[tokio::test]`, so a mark above `#[tokio::test(flavor = "multi_thread", worker_threads = 2)]`, a form the tree uses (`crates/host/tests/abandoned_write.rs:233`), is not seen and the halves check fails as if it were missing. Accept an argument list, for example `#\[(?:tokio::)?test(?:\(.*\))?\]`.
- [x] `:1008-1014`: the halves check runs one way. Each TypeScript-half exemption must have its mark, but a `// TypeScript half:` mark naming no exemption is never reported, as `// Case:` marks are. `typescriptHalvesIn` is read only for the files an exemption names as its `rustHalf` (`:1010-1012`), so a stray mark in any other file is never seen. Collect the marks from every file in `POSTGRES.files`, and assert each names a TypeScript-half exemption whose `rustHalf` is the file holding the mark.
- [x] `:776-779`: `POSTGRES.files` reads `crates/host/src/sql/postgres/` but not the store's module file `crates/host/src/sql/postgres.rs` beside it, which the SQLite list reads instead (`:54-56` excludes only `/sql/postgres/`). A `// Case:` mark on an inline test there would count for SQLite. Add the file to `POSTGRES.files` and exclude it from the SQLite list. This predates #575.

### `serve_postgres.rs`'s partial port (#573)

- [x] `crates/cli/tests/serve_postgres.rs:406` marks `announces_before_the_database_answers_and_initializes_it_once_it_does` as the port of `test/integration/database-http-runtime.test.ts`'s "recovers through the shared retry after a transient startup failure (PostgreSQL)", so the ports test counts it fully ported, while the comment above it (`:397-405`) says it leaves out that case's assertion of one report of the transient failure. The difference is recorded only in that comment. Record it beside the ports test's accepted differences, or decide that the comment is enough.
- [x] The same test checks that the listing holds one Space (`:431-432`), but not that its title is `'New space'`, which the TypeScript case asserts and the comment does not name as a difference. Assert the title, as the test above it does at `:391`, or name it in the comment.

### Seen while merging, not from this chain

- [x] `packages/app/e2e/editing.spec.ts:857`, "An Edit size larger than the canvas draws capped and in view, and stays stored" (from #551), failed in e2e shard 1 on #562, #572 and #571 on 2026-11-29: the poll at `:910-913` (at `f681841c`) waits 5 s for the drawn size to grow and times out. It failed all three attempts on #572's first run and passed on a re-run each time; `main`'s own run passed it. Find why the size sometimes does not grow within the poll.

### Found by the mutant re-run at `72159dad`

- [ ] Mutants A07 and A08 in `.scratch/rust-postgresql-parity-audit/mutants.md` are killed only when the whole `postgres` and `postgres_concurrency` binaries run together, through tests timing out. The one test each row names (`postgres` › `contract::commits::answers_a_stale_revision_on_the_aggregate_path_as_a_conflict` for A07, `contract::broken::replaces_an_invalid_aggregate` for A08) passes with its mutant applied. Find why, and add a test whose own assertion fails under each mutant.

### Not taken

- CodeRabbit's "Verification Evidence" check on #570–#577 asks for local `pnpm verify` and `pnpm e2e` output. AGENTS.md hands the full suite to CI, and each PR merged on a green `CI passed`.
- On #577, CodeRabbit's index row for ADR 0183 (the index lists accepted ADRs only) and its "Export" as a noun (Storage uses it the same way) were refuted.
- On #573, that the CLI's report of each failed start-up attempt to standard error is untested: `serve_postgres.rs` › `gives_up_after_two_confirmed_invariant_failures_and_keeps_serving` counts "Failed to establish the Meta Space at startup" in `serve`'s standard error (`:696-708`), so it fails if `serve` stops passing that report on. The comment at `:402-405` names only the host's test of the report; it could name this one too.
- On #577, that accepted ADR 0177's `Refined by: 0183` (`docs/adr/0177-the-rust-postgresql-store-mirrors-the-typescript-lock-protocol.md:6`) should wait until 0183 is accepted: `test/unit/adr-status-blocks.test.ts` requires every `Refines` of an ADR that is not rejected to be answered by a `Refined by`, so proposed 0183's `Refines: 0177` needs the link now.
- On #573, that its PR body says `trims_the_value` carries no mark. The PR has merged; the ticket 02 item above corrects the files that say the same.

## Comments

### 2026-11-29, fixed on `fix/rust-postgresql-store-17-review-findings`

Every item is ticked but two. Each was checked against `main` at `b123bfb6` first; the behaviour fixes have a test that failed before the fix.

- **Rust (#568, #570, #573–#577 items):** `commit_sequences` skips a stale step at revision 0 (`commit_sequences::expected_revision`), and its docs, citation and the lineage in `memory.rs` and `postgres_properties.rs` are corrected. The rows tests share `TABLES`, the Edit and `repository_contract::KeyOrder` through `rows_support`. The host's `connect_options` leaves out `sslpassword` (`sql/postgres/tests.rs` › `hand_sqlx_what_it_reads`). The PostgreSQL store's module doc names unlocked writes; the gone-collision test is in `given_a_collision_gone_when_read_again`; `waiting_on_a_row_lock` names its task; `serve_postgres.rs` asserts the recovered Space's title and its comment names both tests that hold the start-up report.
- **Ports test:** `TYPESCRIPT_HALF` reads a mark above a test attribute with arguments; a `// TypeScript half:` mark in any PostgreSQL file must pair with an exemption naming that file; `crates/host/src/sql/postgres.rs` is read for PostgreSQL, not SQLite. The store's module files are named once (`POSTGRES_MODULE_FILES`), and the three TypeScript halves by name (`POSTGRES_ROWS_TYPESCRIPT_HALVES`) rather than counted. Recording `serve_postgres.rs`'s partial port as an accepted difference does not fit: `acceptedDifference` replaces a port, so the comment beside the port stays the record.
- **Parity audit:** mutants A02, A04, A05, A09, A19, A22 and A24 were re-run against `main` on PostgreSQL 14.19 and each was killed by the test its ticket names. Tickets 01, 02, 04 and 07 are resolved; ticket 03 is `ready-for-human`, waiting on ADR 0183's acceptance. The report, case map and claims are corrected.
- **Mutation record:** `.cargo/mutants.toml`'s comment says why it runs `--run-ignored=all` and the `commit::` tests, and the deviations from ticket 13 are recorded in the record alone, since a comment carries no history; why the 14.19 run stands for 17.5 is argued there from the release notes and CI's 17.5 run, with its limits; `scripts/mutants-rust-postgres.sh` pins cargo-mutants 27.1.0. It changes to the repository root before it checks the version, and with `mise` on the PATH a failing `mise exec` stops it with mise's own error rather than a `cargo install` hint; each path was run with a fake `mise` or `cargo` on the PATH, and `shellcheck` passes.
- **ADR 0181 and the desktop:** 0181 records `Refines: 0155, 0171` with the reverse links, and ADR 0163 under `Related`, not `Refines` (G9). `docs/agents/workflow.md` says a proposed ADR "binds nothing" and that `Refines` "narrows or fixes a boundary without replacing", so a proposed ADR has no binding decision for an accepted one to refine. 0181 does not depend on 0163 being accepted: its last decision states the close-wait rule for a database window itself (ten seconds, then Keep waiting or Close without saving, the shell never deciding), and that statement binds as 0181's. Accepted ADR 0164 relates to 0163 the same way. If 0163 is accepted, a refining link can be added to both status blocks then.
- **The origin key's encoding (G5):** ST-121 states it, with a dated trace entry, rather than waiting for the next ADR touching the origin. `docs/agents/workflow.md:39` says: "A ruling that settles which source holds, or records detail no ADR decides, belongs in the owning requirement and its dated trace." ADR 0181 names the parts of the key and no encoding, so the encoding is detail no ADR decides, and ST-121 owns the origin. An ADR is for a decision that is hard to reverse, surprising and a real trade-off (`workflow.md` › When to write an ADR); the encoding is none of those beyond what 0181 already decides. ST-121 cites `src/database/tests.rs` › `spells_each_part_of_its_identity_as_a_form_value`, which asserts the exact spelling; the test it cited before only checks that two keys differ.
- **`CONTEXT.md`** defines SQLite file and PostgreSQL database by name, definition and _Avoid_ alone; which command serves or migrates each is Storage's. The bare "kind" is gone from the desktop files. ADR 0181's own `pg` and "kind" stay: its body is append-only.
- **The flaky e2e test:** already fixed on `main` by #590 (`a2c35913`). The three failures ran on heads without it; it reproduced 3 in 20 at `170deabd` and 0 in about 330 runs on `main`.

Left open:

- The origin taking missing URL parts from `PG*` variables (G6) is a product decision. Recommendation: keep it, since the key should name the database actually connected to.
- Ticket 15's last criterion waits on `.scratch/start-window/issues/03-reopen-recent-spaces-at-launch.md`.
- Mutants A07 and A08 are killed only by timeouts across whole binaries; no test's own assertion kills either (see the section above).
