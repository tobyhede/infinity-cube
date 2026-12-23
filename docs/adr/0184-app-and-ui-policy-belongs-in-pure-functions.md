# App and UI policy belongs in pure functions

Status: proposed
Date: 2026-11-30
Related: 0081, 0178, 0182

NV-79 ([ADR 0081](0081-navigation-answers-its-own-address-and-never-learns-what-a-url-is.md)) has one pure function decide browser history. Nothing says the same for the decisions a React component or hook makes about what it draws and shows, so they keep landing in hook bodies and `useMemo` calls. The editor camera shows the cost: the rules were pure functions (`visibleCanvasCap`, `panToEditor`), but the main canvas and an embedded Map wired them together in two different ways, one of them setting state during render with its own copy of the cap, and the fixes for ADR 0178 and ADR 0182 kept landing in that wiring, where no unit test reaches.

**Extract shared rules and local policies with distinct cases.** In `packages/app` and `packages/ui`, put a rule used by multiple components or hooks in one pure TypeScript function. Apply the same rule to local policy when combinations of inputs determine outcomes that need direct tests, such as where focus returns after closing an editor, how a camera fits a Resource, or which editor state follows an event. Pass differences between callers as inputs. Simple presentation conditions can stay in React, such as rendering details when `isOpen` is true or displaying a label supplied by a prop.

**React reads inputs and applies the result.** The policy function takes its inputs explicitly and imports no React, store or React Flow values. Type imports still follow package boundaries. Domain rules belong in `core` or `graph`. Unit tests call the function directly. Components and hooks read props, state and refs, call the function, and apply the outcome. Components and hooks handle event timing and effect lifecycle.

**It does not loosen cross-module coordination.** [Cross-module coordination](../agents/workflow.md#cross-module-coordination) still governs a coordinator that updates several modules: it keeps its pure core private and exposes one operation, not a plan for callers to run. Export the policy functions this ADR covers so their tests can call them.

**It binds new and changed code.** The app and UI packages already export about forty hooks, and some hold policy. They are not swept. A hook that holds policy covered by this ADR is fixed when that policy next changes; other edits to the file do not require it. Reviewers enforce this. No lint rule checks it.

**Rejected approach — keeping policy in hooks and testing only through rendering.** Keeping policy beside the state it reads makes its outcomes harder to test directly and lets callers wire up the same policy differently. Extracting a pure function costs an extra function and explicit inputs.

**Rejected: requiring extraction for every conditional.** Routine rendering guards are easier to read beside the JSX they control. Extracting shared rules and local policies adds a function and explicit inputs where direct tests can cover the outcomes.
