# 17 — Review findings left open when the chain merged

**Status:** needs-triage

**Blocked by:** none.

**What to build:** Close, or decide not to close, the review findings that were still open when PRs #562, #570–#577 merged on 2026-11-29. Each was checked against its PR's head by an audit of the PR's review feedback and judged safe to merge without. The blocking ones were fixed before merge: the two in #570 (the comment on the row-gone update test, and the no-server mutant's catalogue entry) and the four on ADR 0181 in #562. Line numbers are at the heads the audits read: #570 at `ee0b02d8`, #572 at `b3c1cfec` (with #562 at `8da6b6f0`).

### Code that reached `main` through #568

- [ ] `crates/host/tests/commit_sequences/mod.rs`: `Expected::Behind` at revision 0 gives the current revision, so some "stale" steps are not stale (#570 thread, F1).
- [ ] `crates/host/tests/commit_sequences/mod.rs`: the doc saying a sequence has "up to `steps`" steps is off by one (F2).
- [ ] `crates/host/tests/commit_sequences/mod.rs`: `ORDINARY`'s doc mentions Meta, which it does not hold (F3).
- [ ] `crates/host/tests/commit_sequences/mod.rs:1` cites the resolved ticket `rust-sqlite-test-coverage 07`, against `docs/agents/workflow.md:170` (F4).
- [ ] `crates/host/src/memory.rs:94-96` makes a claim about the TypeScript memory backend (`MemorySpaceBackend`) and names no test that holds it (`workflow.md:159`) (F6). The same #570 thread's first point (F5) is fixed; resolve the thread with this one.
- [ ] `crates/host/tests/postgres_properties.rs:1-3` carries lineage (F7).

### Ticket 13's mutation audit (#570)

- [ ] `.cargo/mutants.toml:31-39` runs `--run-ignored=all` and the `commit::` library tests. Record that as a deviation from ticket 13 and why: the `commit.rs` survivors are killed only by `commit::tests` (F13).
- [ ] `.scratch/mutation-testing/rust-postgresql-store.md:27,126`: the run used PostgreSQL 14.19, not Compose's `postgres:17.5` the ticket names. Re-run on 17.5 or say why 14.19 is equivalent (F14).
- [ ] The same file pins cargo-mutants 27.1.0 only in prose (`:12-20`); pin it where the command runs (F15).
- [ ] `crates/host/tests/rows_support/mod.rs:143-182`: `keys_sorted` and `key_order_free` repeat `repository_contract::InKeyOrder` (F8).
- [ ] `keys_by_jsonb` is a bare `bool` flag; name the two cases (F9).
- [ ] `postgres_rows.rs` and `sqlite_rows.rs` duplicate each other (F10).
- [ ] The `Debug` test matches the exact derived text (F11).
- [ ] A `super::super::super` path (F12).

### ADR 0181 and ticket 15 (#562, #572)

- [ ] ADR 0181 gives no encoding for the PostgreSQL origin key. The code percent-encodes `user@host:port/db` and tests it; the next ADR touching the origin can say so (G5).
- [ ] The origin takes parts of the URL the person left out from `PG*` environment variables, as "as the connection resolves it" allows. Decide whether that is wanted (G6).
- [ ] `sslpassword` was kept in the URL the shell shows and keeps (G7). PR #583 drops it from the shown, kept and connected URLs; merge it. ADR 0181 still says `pg` where the shell uses `sqlx`, and does not name `sslpassword` among the secrets it drops; the next ADR touching the shell's secrets can say both.
- [ ] ADR 0181's status block should record `Refines: 0155, 0163, 0171`, with the reverse links (G9). Its closing decision relies on ADR 0163, which is only proposed.
- [ ] `CONTEXT.md` has no entries for "SQLite file" or "PostgreSQL database", and a bare "kind" appears at `closing.js:18`, `closing.test.tsx:72`, `database.rs:11` and ADR 0181 (#572, CodeRabbit F2, F3).
- [ ] Ticket 15's last criterion, recent entries for databases, waits on the desktop's recent history (ST-131).

### Seen while merging, not from this chain

- [ ] `packages/app/e2e/editing.spec.ts:857`, "An Edit size larger than the canvas draws capped and in view, and stays stored" (from #551), failed in e2e shard 1 on #562, #572 and #571 on 2026-11-29: the poll at `:900-909` waits 5 s for the drawn size to grow and times out. It failed all three attempts on #572's first run and passed on a re-run each time; `main`'s own run passed it. Find why the size sometimes does not grow within the poll.

### Not taken

- CodeRabbit's "Verification Evidence" check on #570–#577 asks for local `pnpm verify` and `pnpm e2e` output. AGENTS.md hands the full suite to CI, and each PR merged on a green `CI passed`.
- On #577, CodeRabbit's index row for ADR 0183 (the index lists accepted ADRs only) and its "Export" as a noun (Storage uses it the same way) were refuted.
