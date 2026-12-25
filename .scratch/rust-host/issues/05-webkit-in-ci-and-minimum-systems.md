# 05 — WebKit in CI, and the desktop application's minimum systems

**Status:** ready-for-agent

**Blocked by:** 01 (ADR 0157 accepted), 04.

**What to build:** A Playwright WebKit project beside Chromium for `pnpm e2e`, fixes for what fails, and the oldest macOS and WebKitGTK versions that pass, recorded in the Tauri bundle configuration (04) and the UI requirements.

Decide whether the Ladle story suite (`pnpm e2e:ladle`) also runs in WebKit, which ADR 0157 leaves to this ticket, and record the decision and its reason here.

How the minimums are found: Playwright's WebKit is a current build, not a system one, so it shows what fails in WebKit but not which old system still works. For macOS, run the suite in the desktop application on the oldest macOS a CI runner offers and step forward until it passes; if that oldest runner already passes, try older releases on a machine or virtual machine of our own, stepping back until one fails or lacks the codecs, since ADR 0157 asks for the oldest version that passes, not the oldest CI offers. Check first that the system's WebKit provides the native `Uint8Array` base64 and hexadecimal codecs (ADR 0071); for WebKitGTK, the same against the WebKitGTK versions of the distributions the Linux bundle targets. This ticket chooses those distributions and records them here, and 23 packages for the list it finds here, so neither waits on the other. Record each version tried and its result.

This ticket owns `bundle.macOS.minimumSystemVersion` in `packages/desktop/src-tauri/tauri.conf.json` (unset today); the WebKitGTK minimum goes in the Linux bundle's package dependencies in 23.

- [ ] WebKit project green in CI and required by the gate.
- [ ] Ladle in WebKit decided, and recorded with its reason.
- [ ] `minimumSystemVersion` set in `tauri.conf.json`, and the macOS and WebKitGTK minimums recorded in the UI requirements, each with the versions tried that set it.

## Outcome (26 December 2026, GitHub issue 642)

### Ladle in WebKit

The Ladle story suite stays in Chromium. A story is evidence that a component behaves as the application does, and nothing ships it. The application is what the desktop applications draw in WebKit, and its suite now runs there. A second engine would double the longest browser job to test a surface no presenter opens. The cost accepted: a behaviour proved only by a story is not checked in WebKit.

### Tests that stay in Chromium

Five tests drive the browser through the Chrome DevTools Protocol, which Playwright's WebKit does not have. Each is skipped in WebKit with that reason: the two touch resizes in `editing.spec.ts`, the two touch connections in `edge-attachment.spec.ts`, and the crashed presenting window in `notes-window.spec.ts`.

### Distributions

The `.deb` is for Debian 12 and 13 and Ubuntu 22.04 and 24.04. The `.rpm` carries the same floor under Fedora's package name and has not been built or installed.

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

