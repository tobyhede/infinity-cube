# One package holds the host-process protocol the test suites drive

Status: accepted
Date: 2026-12-23
Refined by: 0202
Related: 0155

The Rust CLI writes one JSON line on standard output when it starts (Storage ST-120): `listening` with its port, or `refused` with why. Three test drivers start a host and read that line. The HTTP conformance suite (`conformance/http/host-process.ts`) does, and the PostgreSQL and SQLite restart proofs reach it through `test/support/restart-proof-host.ts`. The browser suites' Rust hosts (`packages/app/e2e/rust-host.ts`, ST-132) do too. The browser suites kept their own copy of the schema, the reader, the free-port helper and the spawn, deadline and stop code. The lint rule against a relative import that climbs out of a package stopped `packages/app` importing from `conformance/`, which is not a package (#793, #797).

## The decision

- **`@project/host-process` (`packages/host-process`) owns the protocol a test drives a host process by.** It holds the startup message schema and its reader, the free loopback port helper, and the lifecycle: spawn with a hook that is handed the kill at once, wait for the startup message within a deadline, wait for a refusing host to exit, and stop with SIGINT then SIGKILL after a grace period. It also runs a command such as `init` to its exit within a deadline.
- **The package's startup message is the protocol's own, and a suite extends it.** The conformance suite adds the desktop sidecar's optional launch secret to `listening` through `startupMessageReader`. The package names no secret, launch lock or HTTP request.
- **It reaches no other project package.** It holds only Node processes, pipes and sockets, and `zod`. It is test tooling: no product code imports it, and `@project/app` lists it as a development dependency for its browser suites.
- **The conformance suite and the browser suites import it as `@project/host-process`**, each without a copy, a lint suppression or a relative path out of its package.

## Why

There is one wire line, so there should be one reader. Two readers can drift apart, and a change to the CLI's line would then break one suite and not the other. A package is the one way `packages/app` may share code with the root's `conformance/` and `test/` without breaking the package-boundary lint rule.

## Rejected

- **Making `conformance/` a package that `@project/app` depends on.** The conformance suite holds cases, a fixture, an export oracle and the Node host, which import the root's `src/`. A package that the browser suites depend on would take all of that, or need the same split.
- **Exempting `packages/app/e2e` from the lint rule against climbing out of a package.** The rule is what keeps package boundaries checkable, and an exemption for test files is the first of many.
- **Keeping the two copies with a comment naming each other.** That is what #793 did on purpose, until this decision.

## Consequences

A change to the startup message changes `packages/host-process/src/startup-message.ts` and `conformance/http/README.md`, and both suites see it. A new driver of a host process starts from the package, not from a copy of it. The package's tests (`packages/host-process/test/`) run in the unit suite. Every wait the package makes has a deadline (startup, refusal, the SIGINT grace period, a run to its exit), so it takes no `AbortSignal`: only test suites drive it, and none has a wait of its own to cancel.
