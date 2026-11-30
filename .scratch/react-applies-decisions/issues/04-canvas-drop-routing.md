# Decide canvas drop and paste routing outside React

Status: ready-for-agent
Blocked by: None

## What to build

Extract the decision in `SpaceCanvas` as described in the [audit](../spec.md). Cover root and embedded space, disallowed drops and stale targets.

## Acceptance criteria

- React reads inputs and applies the outcome. The decision module imports no React.
- Direct unit tests cover the outcome and unchanged identity where the decision returns state.
- Existing component and browser tests pass unchanged.
- Lower each affected per-file ceiling in the same commit.
