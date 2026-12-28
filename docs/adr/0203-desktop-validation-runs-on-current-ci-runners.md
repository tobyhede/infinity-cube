# Desktop validation runs on current CI runners

Status: accepted
Date: 2026-12-28
Refines: 0157

## The decision

Run the full browser end-to-end suite in Playwright Chromium and WebKit on every pull request. Smoke-test desktop builds on the current release CI runners. The desktop smoke test checks that the bundled application opens a Space using the runner's system webview.

Keep the declared installer floors of macOS 15.2 and WebKitGTK 2.46.1 where the package format can enforce them. The native typed-array codecs set those floors. Desktop validation on the current runners replaces the requirement to run the suite on the oldest compatible systems. The declared floors identify where the required codecs are available. Test results identify the runner versions exercised.

## Why

Current runners provide repeatable checks of browser behavior and desktop startup. Testing older system releases would require maintaining additional machines or images. We accept that the full desktop suite has no test result at the exact installer floors.
