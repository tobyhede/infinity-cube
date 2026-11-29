# 02 — One Rust repository contract, run by every store

**Status:** resolved

**Blocked by:** rust-host/15, 01.
**Waits on:** nothing outside this plan: #520, #521 (rust-host 15) and #528 have merged. Lands **instead of** the SQLite-only ports #528's 04, 05, 06 and 12 describe, and before #528's 03 and 13, which this rewrites in its first commit: #528's 03 reads the table file as part of the SQLite adapter, its pending exemptions name this ticket for every contract case, and #528's 13 keeps only the races that are not table cases.

**What to build:** The Rust counterpart of `spaceRepositoryContract` (`test/support/repository-contract.ts:347`): the contract's cases written once in `crates/host/tests/repository_contract/`, generated per store by a `repository_cases!(harness)` macro, as `http_conformance::cases!` generates the HTTP cases per adapter. Each case asserts the contract's absolute answers (values read back after a reopen), never agreement with another store.

- [x] A `Harness` trait mirrors `RepositoryHarness` (`repository-contract.ts:234-279`): open, reopen as a fresh host, arrange each broken state, remove the Meta identity, write a raw revision, take the Resource ids written since the last call, and recreate a Space's Resource rows before the next row lock. A store that cannot provide a member says so, and the macro emits that case as a test that reports a skip with its reason (never an empty pass), which the ports test counts as an exemption.
- [x] The Resource-write recording reaches the store of statements behind a `test-support` Cargo feature of `host`, off by default and enabled only by `host`'s dev-dependency on itself. The recreation hook needs the row-lock step 04 adds, so until 04 lands that member is unprovided and the cases needing it (`repository-contract.ts:2444`, both values) are pending exemptions naming 04.
- [x] The memory store and SQLite run the table. Every case #528's 04, 05, 06 and 12 assigned to SQLite is written here, with its `// Case:` line in the table file.
- [x] Each looped name (`repository-contract.ts:530`, `:889`, `:2444`) is one case per value.

**Named mutants (on SQLite, each killed by a table case; the PR records which):** aggregate write path replaced by `abort()`; the Space row not deleted on the aggregate path; `delete_resources_except` a no-op; the expected revision ignored on the aggregate path; the revision not advanced on the aggregate path; deletes interleaved with writes (#528's m05a); `clear` leaves Space rows; `exported_revision` dropped when a row is rewritten.

## Comments

**2026-11-26.** Built on PR #540 as #528's 04, 05, 06 and 12, written in this ticket's table shape by agreement with that PR's thread (01's Comments). This plan's 03 and 06 build on the table once #540 merges; this ticket resolves when it does, after checking each box and named mutant against what landed.

**2026-11-28, implement-tickets run.** Built on PR #557 (`feat/rust-postgresql-store-02-one-rust-repository-contract`, based on `main`, head `08468cdd`). Every acceptance criterion is met by the build's own account, and `CI passed` is green. The independent review found three issues, fixed in round 1 and confirmed by the audit: Resource writes are recorded through `Shared::insert_resource` and `Shared::upsert_resource` (`a759283b`); `repository_cases!` gains an `every_member` mode that SQLite's harness uses, so a member that cannot be provided fails (`08468cdd`); and the `take_resource_writes` doc matches `sql.rs`. Nothing is open. What remains is the maintainer's: mark the PR ready and merge it. Do not rebuild this ticket. #559 (03) is based on this branch.

**2026-11-28, review and fixes.** PR #557 is at head `9178d923`, with `main` merged in, and `CI passed` is green. An independent review found no blocking defect.
- **Fixed.** Two tests in `crates/host/src/sql/tests.rs` (`mod races`) port the TypeScript case "refuses a %s-path commit whose row moved before the lock, writing no Resource", one per value: `a_fast_path_commit_whose_row_moved_before_the_lock_conflicts_writing_no_resource` and `an_aggregate_path_commit_whose_row_moved_before_the_lock_conflicts_writing_no_resource`. They replace the unmarked fast-path test `a_revision_moved_under_the_row_lock_conflicts_with_the_space_read_afresh`, and the `ROW_LOCK` exemption is gone. Both fail under a mutation of the stale-at-row-lock check in `write_changes`.
- **Fixed.** The ports test also holds that `crates/host/src/sql.rs` asks the store to write a Resource row only in the two recording wrappers and the recreation hook, and that a harness file invokes `repository_cases!` once.
- **Fixed.** Two stale comments: the hook's doc in `sql.rs`, and the feature comment in `Cargo.toml`.
- **Refuted.** A recreation stays armed when no row lock is reached. That is the documented behaviour, and it matches the TypeScript reference.
- **Decided by the maintainer.** The ports test does not tally the memory store's skipped contract cases (19 of 82). SQLite's fail-on-skip is the resolution.

**2026-11-30, closed.** Merged in #557. Each box checked on `main` at `c9ddffe6`:
- `Harness` and `repository_cases!` are in `crates/host/tests/repository_contract/mod.rs`. A member a store cannot provide answers `Unprovided`: the test prints "skipped: <why>", or fails under `every_member`, which SQLite and PostgreSQL use. The memory store's reasons are in `crates/host/tests/memory_contract.rs`.
- The `test-support` feature in `crates/host/Cargo.toml` is off by default and turned on only by `host`'s dev-dependency on itself. Ticket 04 has landed, so SQLite's and PostgreSQL's harnesses provide the recreation hook, and no exemption names 04.
- `memory_contract.rs` and `sqlite_contract.rs` run the table. `test/unit/repository-contract-rust-ports.test.ts` › "the Rust SQLite repository" › "ports every case it does not exempt" and "runs every contract case it marks as a port, through the table" pass.
- The three looped names are in that test's `VALUES`, with one `// Case: … (<value>)` per value in `broken.rs`, `lifecycle.rs` and `commits.rs`; "give the contract its 73 cases, three of them run for two values each" passes.
- #557's body names the table case that kills each named mutant.
