# 02 — A Space Resource's framing is called a camera in the code

**Status:** needs-triage

**Kind:** naming.

## Background

The canvas has one camera: React Flow's viewport, which the author pans and zooms (RD-64). A Map drawn inside a Space Resource is not a second React Flow: its Resources are nodes of the same React Flow, placed by the Space Resource's framing, an authored offset and zoom inside the window (RD-60, RD-61), and clipped to the rect (RD-5). PR #605 renamed the framing parts of `editor-in-view.ts`, `EmbeddedMapAuthoring.tsx` and their tests from camera to framing (`DrawnFraming`, `drawnFraming`, `authoredFraming`), so that "camera" names only the canvas view.

## What is wrong

The older names still call the framing a camera, so a reader of the code thinks a Space Resource has a camera of its own:

- `packages/app/src/space-resource-framing.ts:15` `embedCamera`, and its comment at `:12` ("framing is a camera").
- `packages/app/src/camera.ts:16` `spaceResourceEmbedCamera`, a wrapper kept in the camera module, and its module comment at `:7-9`.
- `packages/app/src/components/EmbeddedMapAuthoring.tsx:40, 209`, which imports and calls it.
- `packages/app/test/space-resource-framing.test.ts:4, 16, 23`, including a local named `camera`.
- RD-60's reason, "framing is a camera on the Map" (`docs/requirements/rendering.md:152`), is a metaphor in a requirement; it changes only at a snapshot refresh.

## What to build

- [ ] Rename `embedCamera` to a framing name, for example `drawnFraming(bounds, origin, framing)`, returning the `DrawnFraming` type from `editor-in-view.ts` (or moving that type beside it).
- [ ] Move or rename `spaceResourceEmbedCamera` so the camera module no longer holds framing code. Keep the Fast Refresh reason its comment gives: a component module must not export it.
- [ ] Update the comments and the test local that call the framing a camera.
- [ ] Leave RD-60 for the next requirements refresh, and note it there.

**Named mutants:** none; naming.

## Comments
