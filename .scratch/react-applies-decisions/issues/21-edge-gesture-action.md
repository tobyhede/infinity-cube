# Extract edgeGestureAction

Status: resolved
Blocked by: None

## What to build

Extract endpoint, pointer release and Alt decisions in `useEdgeAuthoring` as described in the [audit](../spec.md). Use the same drop candidate policy for the preview and release. Keep event sampling, authoring eligibility and command dispatch at the boundary.

## Acceptance criteria

- React reads inputs and applies the outcome. The decision module imports no React.
- Direct unit tests cover the outcome and unchanged identity where the decision returns state.
- Existing component and browser tests pass unchanged.
- Lower each affected per-file ceiling in the same commit.
