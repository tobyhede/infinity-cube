# 05 — WebKit in CI, and the desktop application's minimum systems

**Status:** ready-for-agent

**Blocked by:** 01 (ADR 0157 accepted), 04.

**What to build:** A Playwright WebKit project beside Chromium for `pnpm e2e`, fixes for what fails, and the oldest macOS and WebKitGTK versions that pass, recorded in the Tauri bundle configuration (04) and the UI requirements.

Decide whether the Ladle story suite (`pnpm e2e:ladle`) also runs in WebKit, which ADR 0157 leaves to this ticket, and record the decision and its reason here.

How the minimums are found: Playwright's WebKit is a current build, not a system one, so it shows what fails in WebKit but not which old system still works. For macOS, run the suite in the desktop application on the oldest macOS a CI runner offers and step forward until it passes; if that oldest runner already passes, try older releases on a machine or virtual machine of our own, stepping back until one fails or lacks the codecs, since ADR 0157 asks for the oldest version that passes, not the oldest CI offers. Check first that the system's WebKit provides the native `Uint8Array` base64 and hexadecimal codecs (ADR 0071); for WebKitGTK, the same against the WebKitGTK versions of the distributions the Linux bundle targets. This ticket records the Debian package targets. RPM support is deferred to a follow-up that chooses target distributions and verifies installation and the WebKitGTK minimum on each. Record each version tried and its result.

This ticket owns `bundle.macOS.minimumSystemVersion` in `packages/desktop/src-tauri/tauri.conf.json` (unset today); the WebKitGTK minimum goes in the Linux bundle's package dependencies in 23.

- [ ] WebKit project green in CI and required by the gate.
- [ ] Ladle in WebKit decided, and recorded with its reason.
- [ ] `minimumSystemVersion` set in `tauri.conf.json`, and the macOS and WebKitGTK minimums recorded in the UI requirements, each with the versions tried that set it.

## Answer

Written on 26 December 2026, for GitHub issue 642.

### Ladle in WebKit

The Ladle story suite stays in Chromium. A story is evidence that a component behaves as the application does, and nothing ships it. The application is what the desktop applications draw in WebKit, and its suite now runs there. A second engine would double the longest browser job to test a surface no presenter opens. The cost accepted: a behaviour proved only by a story is not checked in WebKit.

### Tests that stay in Chromium

Five tests drive the browser through the Chrome DevTools Protocol, which Playwright's WebKit does not have. Each is skipped in WebKit with that reason: the two touch resizes in `editing.spec.ts`, the two touch connections in `edge-attachment.spec.ts`, and the crashed presenting window in `notes-window.spec.ts`.

### What WebKit does differently

Each of these was seen on 26 December 2026 in Playwright 1.61.1's WebKit (build 2311, which reports Safari 26.5) in the `mcr.microsoft.com/playwright:v1.61.1-noble` image on arm64. Headless, that WebKit is WPE. Headed, under `xvfb-run`, it is WebKitGTK.

- **`:hover` while a button is held.** A handle reached while a mouse button is down does not match `:hover`, headless or headed. Method: `expectPointerOn` in `packages/app/e2e/graph.ts` was made to require `:hover` in WebKit, and `space-resource.spec.ts` › "a connect between two embedded Resources authors the shown Graph, not the host Graph" then failed on that line. Chromium matches.
- **A deferred `ResizeObserver` notice.** WebKit reports "ResizeObserver loop completed with undelivered notifications." and Playwright relays it as a page error. The resize specs met it from time to time. The React Flow patch batches node and handle updates into the next animation frame, and CanvasMapEmbed measures the footer during observer delivery and reports a changed measurement in the next animation frame. This moves writes that can trigger another resize out of the observer delivery cycle. The original trigger was not isolated.
- **Escape while fullscreen.** WebKit keeps Escape for itself while the document is fullscreen, and the page never receives the key. `keyboard-shortcuts.spec.ts` › "? shows the presenting keys, and Escape closes the sheet while presenting goes on" therefore refuses the fullscreen request in WebKit. It does not test, in WebKit, that the sheet's Escape leaves a fullscreen presentation going: there Escape leaves fullscreen, and so presenting (NV-58).
- **A fullscreen left before it is reported.** When Escape is pressed while WebKit is still entering fullscreen, `fullscreenchange` arrives twice, both times with no fullscreen element. Method: listeners on `fullscreenchange` and `keydown` in `presenting-fullscreen.spec.ts` › "by Escape", which failed in 5 runs of 6 with three workers until presenting treated that change as its fullscreen ending.
- **A selection begun by a connection drag.** Drawing an Edge leaves a text selection behind, headless and headed. The next press on a handle inside it starts a native drag (`dragstart`) and the connection receives no more pointer moves. Method: `getSelection()` and a `dragstart` listener in `editing.spec.ts` › "a duplicate Edge is marked invalid while the drag is still live". The application now refuses `selectstart` while a connection is drawn.
- **Paste outside editable content.** Headless, `Control+V` on the canvas sends no `paste` event, because WPE runs an editing shortcut only in editable content. Headed, the same key sends one. The paste specs in `image-resource.spec.ts` send the `paste` event to the focused element in WebKit on Linux.
- **A read cancelled by a reload.** A reload cancels a read still in flight, and WebKit logs "… due to access control checks.", which Playwright relays as a page error. Method: a `pageerror` listener printing the stack in `editing.spec.ts` › "the Resource affordance opens rendered Markdown and edits it in place", which reloads after a Save; the stacks ended in the `FileReader` and the `fetch` that `source-edited.tsx` reads a text with, whose promise has a rejection handler. The specs wait for reads to finish before reloading. The gate in `packages/app/e2e/fixtures.ts` records every page error.
- **Overlapping history traversals.** In `held-traversal.spec.ts`, Chromium visited entries `5 → 0 → 3 → 5 → 3` while WebKit visited `5 → 3 → 5 → 3`. Both returned to held entry 3 and kept the Pictures Map selected. The test checks that final state after the queued jumps, which can produce different intermediate visits.
- **Time.** In CI run 51862969018, `space-resource.spec.ts` › "Space Resource context menus author the target with the Dock commands" took 16.3 seconds in Chromium and passed the 30-second limit in WebKit on all three attempts. It is marked slow in WebKit.

### Distributions

The `.deb` is for Debian 12 and 13 and Ubuntu 22.04 and 24.04. The `.rpm` requires `webkit2gtk4.1`, Fedora's package name, with no version: Tauri's RPM bundler (tauri-bundler 2.10.4, `rpm.rs:92-93`) passes each `depends` entry to `Dependency::any` as the name of a capability, so the entry cannot carry the minimum. It has not been built or installed, and its target distributions are not chosen.

### Versions tried

The check each time was whether `Uint8Array.fromBase64`, `Uint8Array.prototype.toBase64`, `Uint8Array.fromHex` and `Uint8Array.prototype.toHex` are functions. The suite was not run in the desktop application on any of these systems: Playwright drives its own WebKit build and cannot drive a WKWebView or a WebKitGTK window.

macOS, in the system's JavaScriptCore (`osascript -l JavaScript`):

| macOS | Result |
| --- | --- |
| 26.4.1 (JavaScriptCore 21624.1.16.11.4) | all four present |
| 15.2 | not run. WebKit's notes for Safari 18.2 say it added the codecs and that it ships in macOS Sequoia 15.2. |
| 15.0, 15.1 and older | not run |

The minimum is macOS 15.2 on WebKit's word, not on a run. No CI runner was tried, since CI runs on pull requests only and this was written before the pull request existed.

WebKitGTK, in `jsc` from the same source package as `libwebkit2gtk-4.1-0`, in arm64 containers:

| WebKitGTK | From | Result |
| --- | --- | --- |
| 2.44.0-2 | Ubuntu 24.04, release pocket | all four absent |
| 2.46.0 | — | not tried |
| 2.46.1-0ubuntu1 | Ubuntu 24.10, release pocket | all four present |
| 2.46.6-1 | Debian sid snapshot of 1 March 2025 on Debian 12 | no result: `jsc` stopped on an illegal instruction, with its JIT on and off |
| 2.48.0-1+b1 | Debian sid snapshot of 25 March 2025 on Debian 12 | no result, the same way |
| 2.48.3-0ubuntu0.24.10.1 | Ubuntu 24.10, updates | all four present |
| 2.50.4-0ubuntu0.22.04.1 | Ubuntu 22.04, current | all four present |
| 2.50.6-1~deb12u2 | Debian 12, current | all four present |
| 2.52.6-0ubuntu0.24.04.2 | Ubuntu 24.04, current | all four present |
| 2.54.5-1~deb13u1 | Debian 13, current | all four present |

The minimum is WebKitGTK 2.46.1, the oldest that answered with the codecs. Each of the four distributions' current WebKitGTK is above it.

### Still open

- Run the application in the desktop shell on macOS 15.2 and on WebKitGTK 2.46.1, and on the release before each.
- Check the codecs on the macOS runners CI offers, with the `osascript` line above.
- Choose the `.rpm`'s target distributions, and make the `.rpm` refuse a WebKitGTK older than 2.46.1.
- `keyboard-shortcuts.spec.ts` › "the arrow keys follow the Active Graph, and Shift and an arrow move the Resource" failed in WebKit in 2 runs of 15 with three workers, at the `toBeFocused` after `a.focus()`. It fails the same way without this ticket's fixes. The cause was not found.

