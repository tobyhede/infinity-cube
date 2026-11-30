# 29 — Migrate from the desktop application on request

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** 27.

**What to build:** Possibly, an offer in the desktop application's refusal of a database that is not migrated (`not_established`, `packages/desktop/src-tauri/src/server.rs`) to migrate it when the person asks, instead of only naming `infinity-cube migrate` to run in a terminal. 27 puts the migrator in a crate of its own, `migrations`, which the desktop takes only for test setup; offering this would make it an ordinary dependency of the desktop shell, so the shell would ship a migrator and compile `sqlx`'s macros again, a cost to weigh with the decision. It was kept out of 27 on 2026-11-29 as a product decision, not a refactor.

It changes decisions, so it needs a new ADR before any code: ADR 0174 (and ST-125) say only `infinity-cube migrate` migrates and no host migrates on start, and ADR 0181 says the desktop shell migrates nothing. ADR 0174 rejected `serve` migrating *on start*, as a side effect of serving; a migration the person asks for is a different case, which the ADR would have to weigh. The UI work starts with the `shadcn-first-ui` skill.

- [ ] Decide whether the desktop offers to migrate, for SQLite only or both stores, and what it says about a database holding tables but no `_sqlx_migrations` (which `migrate` refuses, saying to reset it).
- [ ] If yes: an ADR amending 0174 and 0181, then the offer, its confirmation and its failure notice.
