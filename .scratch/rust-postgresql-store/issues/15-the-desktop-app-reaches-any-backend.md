# 15 — The desktop application opens a Space from any backend

**Status:** ready-for-agent

**Blocked by:** `.scratch/start-window/issues/03-reopen-recent-spaces-at-launch.md`, for the recent entries. The Storage box waits on the next requirements refresh.

**Why:** The desktop application should be able to reach any backend, not only an Aggregate directory. Today it opens a folder and nothing else: ST-121 and ST-131 in `docs/requirements/storage.md`, ADR 0155 and ADR 0171. The Rust host it embeds (`crates/host`) already has a memory store, a SQLite repository and, from this plan, a PostgreSQL repository, and every one of them is compiled into the shell (PR 541 keeps the `sqlx` `postgres` and TLS features on `host` for every program, on purpose). What is missing is a way to choose one, and a window served from it.

**What to decide (the ADR):**

- What a "backend" is to a person: a folder, a SQLite file, or a PostgreSQL URL. Whether a hosted InfinityCube over HTTP is also in scope.
- How the Start window and File › Open… offer each. How a recent entry names a database without storing its password.
- What a database-backed window does where a folder-backed one Exports: it has no Export and no directory lock, as `infinity-cube serve` has none.
- The origin each window gets. Today it is `infinitycube://<key>`, with `<key>` taken from the folder path (`src/address.rs`). It needs a key for a database that keeps two backends' `localStorage` apart and does not leak credentials.
- Whether the shell migrates a database. `serve` never does (ST-120). An empty SQLite file it creates may need `migrations-sql/` applied.
- Closing: ST-122's wait for unwritten Edits applies to Export. Say what it means when every commit is already durable.

**What to build (after the ADR):**

- [x] The Start window and File › Open… offer a SQLite file and a PostgreSQL URL beside a folder (as built under ADR 0181: File › Open… stays the folder chooser, and the two are File menu items beside it), each opening a Space window served by the host over that repository through the `infinitycube` scheme.
- [ ] Recent entries for each backend, with no secret stored in them. This waits on the desktop's recent history itself (ST-131's Recent and set to reopen, `.scratch/start-window/issues/03-reopen-recent-spaces-at-launch.md`), which is not built: the shell hands the Start window no recent Space for a folder either.
- [ ] Storage's desktop rows and ST-121/ST-131 restated by the next requirements refresh. No refresh has run: `python3 scripts/adr_snapshot.py check` still lists ADR 0181 as new since the last stamp, though `docs/requirements/storage.md` already cites it in the desktop row, ST-121 and ST-131.
- [x] Tests: the scheme handler over the SQLite and PostgreSQL repositories, run against the HTTP conformance table as `src/scheme/tests.rs` runs it over a folder, with the PostgreSQL tests ignored by default and run in the `rust` job as the other `postgres*` binaries are.

**Named mutants:** none yet. The ADR settles the behaviour they would target.

## Comments

**2026-11-28, implement-tickets run.** The run's build of this ticket wrote the ADR and stopped, because the build items wait for it. The maintainer accepted it as ADR 0181 on 28 November 2026 (PR #562), settling four points: a hosted InfinityCube is out of scope; the shell stores no password, not even in a keychain; the shell neither creates a SQLite file nor migrates a database; and one PostgreSQL database reached by two host names gets two origins. Build to ADR 0181's text. Its Consequences section names the code it touches: `src/scheme.rs`'s `AggregateApplication`, `InFlight::settled`, and the recent history and reopen set (ST-131, not yet built).

The run's branch `feat/rust-postgresql-store-15-the-desktop-app-reaches-any-backend` (`044d0cfb`) holds only the proposed ADR on top of 06's work. It is superseded by #562 and can be deleted. Start the build from 06's branch, or from `main` once 06 has merged, with #562 merged in.

**2026-11-30, built but for Recent and the refresh.** Built to ADR 0181 in #572. #583 drops `sslpassword`, and #598 carries the follow-ups in ticket 17. Each box checked on `main` at `c9ddffe6`:
- Opening: File › Open SQLite File… and File › Connect to PostgreSQL Database… (`packages/desktop/src-tauri/src/menu.rs`), and the Start window's buttons and PostgreSQL form (`packages/app/src/components/StartWindow.tsx`). ADR 0181 keeps File › Open… as the folder chooser, so the two sit beside it as their own items. Tests: `src/open_folder/tests.rs` › `given_a_database_that_opens` and `given_a_database_that_does_not_open`, `src/menu/tests.rs`, `packages/app/test/StartPage.test.tsx`, `packages/app/test/start-shell.test.ts`, and `packages/app/ladle-e2e/start-window.spec.ts` › `start-window-connects-to-a-postgresql-database`.
- Recent entries: not built. They wait on `.scratch/start-window/issues/03-reopen-recent-spaces-at-launch.md`, which ticket 17 also lists.
- Storage: not done as the box asks. The desktop row and ST-121 and ST-131 in `docs/requirements/storage.md` state the database windows and cite ADR 0181, but no refresh has run: `python3 scripts/adr_snapshot.py check` lists 0181 as pending until the next refresh stamps it.
- Tests: `packages/desktop/src-tauri/src/scheme/tests/sqlite.rs` and `postgres.rs` run the HTTP conformance table through the scheme handler. The PostgreSQL tests are ignored by default and run in a step of the `rust` job of their own. 53 passed in run 46262329213, on the same tree as `main`.
- Status: `ready-for-agent`, with `Blocked by:` naming start-window 03. ADR 0181 specifies the recent entries, so an agent can build them once Recent exists; the Storage box closes with the next refresh.
