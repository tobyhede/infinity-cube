# In the app and UI packages, a decision is a pure function and React only applies it

Status: proposed
Date: 2026-11-30
Related: 0081, 0178, 0182

NV-79 ([ADR 0081](0081-navigation-answers-its-own-address-and-never-learns-what-a-url-is.md)) has one pure function decide browser history. Nothing says the same for the decisions a React component or hook makes about what it draws and shows, so they keep landing in hook bodies and `useMemo` calls. The editor camera shows the cost: the rules were pure functions (`visibleCanvasCap`, `panToEditor`), but the main canvas and an embedded Map wired them together in two different ways, one of them setting state during render with its own copy of the cap, and the fixes for ADR 0178 and ADR 0182 kept landing in that wiring, where no unit test reaches.

**A decision is a pure function.** In `packages/app` and `packages/ui`, anything that decides what a component draws or shows (a size, a pan, the next state, whether to act) is a plain TypeScript function of its inputs. Its module imports no React, store or React Flow value; `import type` is allowed, since a type carries no behaviour, but it does not widen a package boundary: `packages/ui` imports nothing from React Flow, not even a type, because only `react-flow-adapter` and `app` reach it. Its unit tests call it directly. The decision for one concept lives in one function, even when two places draw it: a second place is a parameter, not a second copy. A decision about the domain is not one of these: it belongs in `core` or `graph`.

**A component or hook only applies it.** It reads its inputs (props, store, React Flow, refs), calls the function, and applies the outcome: a store write, a `setViewport`, local state, an effect. Memoising the call, as in `useMemo(() => decide(a, b), [a, b])`, is applying. State that depends on events over time, such as whether the camera is still moving, is read by its own small module and passed to the decision as an input, or used by the hook only to hold back applying an outcome until it is true. The decision is still a pure function of its inputs. Other logic inside a hook body, a `useMemo` or an effect is a defect.

**It does not loosen cross-module coordination.** [Cross-module coordination](../agents/workflow.md#cross-module-coordination) still governs a coordinator that updates several modules: it keeps its pure core private and exposes one operation, not a plan for callers to run. This ADR covers the decisions a single component or hook makes about what it draws and shows, which are exported so their tests can call them.

**It binds new and changed code.** The app and UI packages already export about forty hooks, and some hold decisions. They are not swept. A hook that holds a decision is fixed when that decision next changes; other edits to the file do not require it. Reviewers enforce this. No lint rule checks it.

**Rejected: decisions in hooks, tested by rendering.** It keeps a decision next to the React state it reads, with one file fewer. It was rejected because the decision can then only be tested by rendering through React and React Flow, two places drift into two wirings of the same rule, and the bugs land in the wiring. The cost accepted is a pure module beside each hook that has a decision, and inputs passed explicitly rather than read inside.
