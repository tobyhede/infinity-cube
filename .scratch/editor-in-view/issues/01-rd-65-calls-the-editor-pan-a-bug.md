# 01 — RD-65 calls the editor pan a bug that ADR 0178 decided

**Status:** superseded by ADR 0192

**Blocked by:** None.

**Kind:** documentation.

ADR 0192 retired the Edit size and, with it, ADR 0178's keep-in-view pan, and superseded ADR 0182 whole. `packages/app/src/keep-editor-in-view.ts`, `app/test/keep-editor-in-view.test.tsx` and the e2e test "An Edit size larger than the canvas draws capped and in view, and stays stored" are gone. RD-65 no longer calls any pan a bug: it names the pan that begins a source edit and points to RD-87, which states the pan that clears the Editor Drawer. There is nothing left to build. The text below is kept as the record of what was planned.

## Background

The docs in `docs/requirements/` restate the accepted ADRs as a snapshot, and each requirement ends with a status that compares it with the code. `bug: code differs` means the snapshot judged the code wrong. ADRs the snapshot has not folded in yet are listed as pending by `python3 scripts/adr_snapshot.py check`, and an accepted pending ADR binds where it differs from a requirement (ADR 0175).

## What is wrong

RD-65 (`docs/requirements/rendering.md:160`) says the camera moves on its own only for RD-62, RD-63, React Flow's pan to a keyboard-focused Resource and a Resource reached by its product URL, and "never follows an Edit or an Open". Its source is ADR 0064. Its status is "**bug: code differs**: beginning an edit or changing the visible cap can pan the camera just enough to show the editor, once the camera is at rest".

That pan is decided, not a bug:

- ADR 0178 (`docs/adr/0178-…md:15`): "If the capped editor reaches past the visible canvas, the camera pans the least distance that shows it."
- ADR 0182 (`docs/adr/0182-…md:13`): "When the edit begins or the cap changes, the camera pans the least distance that shows the editor."

Both are accepted, and `adr_snapshot.py check` lists both as "new since the last stamp"; neither is in `snapshot.lock.json`. So RD-65 is stale, not the code (`packages/app/src/keep-editor-in-view.ts`, `panToEditor`).

The impact: a reader who reads RD-65 alone would remove the pan, and an agent following "status distinguishes the requirement from what is built" would treat the editor pan as a defect to fix.

## What to build

- [ ] At the next refresh, RD-65 adds the editor pan to the moves the camera makes on its own: the least distance that shows an editor, only when an edit begins or the visible canvas changes, and only once the camera is at rest (ADR 0178, ADR 0182), citing ADR 0178 and ADR 0182 as sources.
- [ ] RD-65's status becomes `built`, with the tests its status already names: `app/e2e/editing.spec.ts` › "An Edit size larger than the canvas draws capped and in view, and stays stored" and `app/test/keep-editor-in-view.test.tsx` › "waits for a moving camera to come to rest, then pans from where it rests".

**Named mutants:** none; documentation.

## Evidence

Verified at `b123bfb6`:

- `docs/requirements/rendering.md:160` holds RD-65 with the status quoted above.
- `python3 scripts/adr_snapshot.py check` prints `pending: docs/adr/0178-… is new since the last stamp` and the same for 0182.
- `grep -n "0178\|0182" docs/requirements/snapshot.lock.json` prints nothing.

## Comments
