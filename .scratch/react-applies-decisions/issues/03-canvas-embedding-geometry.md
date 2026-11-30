# Decide canvas embedding geometry outside React

Status: ready-for-agent
Blocked by: None

## What to build

Extract the decision in `SpaceCanvas and EmbeddedMapAuthoring` as described in the [audit](../spec.md). Check clipping and coordinate conversion with nonzero origins, asymmetric bounds and zoom. Leave editor-camera paths unchanged.

## Acceptance criteria

- React reads inputs and applies the outcome. The decision module imports no React.
- Direct unit tests cover the outcome and unchanged identity where the decision returns state.
- Existing component and browser tests pass unchanged.
- Lower each affected per-file ceiling in the same commit.
