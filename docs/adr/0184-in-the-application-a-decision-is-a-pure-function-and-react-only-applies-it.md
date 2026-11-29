# In the application, a decision is a pure function and React only applies it

Status: proposed
Date: 2026-11-30
Related: 0081, 0178, 0182

[Cross-module coordination](../agents/workflow.md#cross-module-coordination) already asks for a functional core and an imperative shell, and NV-79 ([ADR 0081](0081-navigation-answers-its-own-address-and-never-learns-what-a-url-is.md)) has one pure function decide browser history. Nothing says the same for the decisions a React component or hook makes on its own, so they keep landing in hook bodies and `useMemo` calls. The editor camera shows the cost: the rules were pure functions (`visibleCanvasCap`, `panToEditor`), but the main canvas and an embedded Map wired them together in two different ways, one of them setting state during render with its own copy of the cap, and the fixes for ADR 0178 and ADR 0182 kept landing in that wiring, where no unit test reaches.

**A decision is a pure function.** In `packages/app` and `packages/ui`, anything that decides (what to draw, a size, a pan, the next state, whether to act) is a plain TypeScript function of its inputs, with no React, store or React Flow import, and its unit tests call it directly. The decision for one concept lives in one function, even when two surfaces use it: a second surface is a parameter, not a second copy.

**A component or hook only applies it.** It reads its inputs (props, store, React Flow, refs), calls the function, and applies the outcome: a store write, a `setViewport`, local state, an effect. A hook that does only this is fine. Logic inside a hook body, a `useMemo` or an effect, beyond reading inputs and applying an outcome, is a defect.

**It binds new and changed code.** The application already exports about thirty hooks, and some hold decisions. They are not swept; a hook that holds a decision is fixed when it is next changed, as the suppressions baseline only shrinks.

**Rejected: decisions in hooks, tested by rendering.** It keeps a decision next to the React state it reads, with one file fewer. It was rejected because the decision can then only be tested by rendering through React and React Flow, two surfaces drift into two wirings of the same rule, and the bugs land in the wiring. The cost accepted is a pure module beside each hook that has a decision, and inputs passed explicitly rather than read inside.
