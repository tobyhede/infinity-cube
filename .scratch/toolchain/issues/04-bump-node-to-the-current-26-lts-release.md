# 04 — Bump Node to the current Node 26 LTS release

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** [01](01-adopt-mise.md).

**What to build:** Move the Node pin from 26.8.1 to the newest Node 26 LTS release at the time of the change (26.13.1 on 2026-11-29). Change it in `mise.toml` and regenerate `mise.lock`. Then move `engines.node`, `.node-version` and any other copy the pin-equality test from 01 holds, until that test passes. Report each file the bump had to touch: after 01, it should be `mise.toml` and its copies only.

**Why:** 26.8.1 came out on 2026-08-26, while Node 26 was still the Current line. Node 26 has been LTS since 2026-10-28, and its LTS releases start at 26.13.0 ([schedule.json](https://raw.githubusercontent.com/nodejs/Release/main/schedule.json), [index.json](https://nodejs.org/dist/index.json)). ADR 0071 says "Future upgrades are explicit maintenance", so this is its own change. Done after 01, it also shows that one edit in `mise.toml` moves every consumer.

## Acceptance criteria

- [ ] `mise.toml` pins the newest Node 26 LTS release, and the PR names it and its release date.
- [ ] `mise.lock` is regenerated for all four platforms.
- [ ] The pin-equality test passes, with every copy of the pin moved.
- [ ] `CI passed` is green, and the release workflow's dry run passes.
- [ ] The PR lists every file the bump touched.

## Out of scope

- Moving to Node 27.
- Upgrading pnpm: [05](05-upgrade-pnpm-from-9.md).
