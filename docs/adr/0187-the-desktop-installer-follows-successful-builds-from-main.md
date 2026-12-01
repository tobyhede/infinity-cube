# The desktop installer follows successful builds from main

Status: accepted
Date: 2026-12-01

The unpinned desktop installer selects the newest main commit that passed CI and completed preview packaging. A version pin selects a manually published tagged release. The CLI and the installed updater continue to use versioned releases (ADR 0169).

A successful main build publishes the Apple silicon disk image and its checksum together in a prerelease named for the source commit. A fast-forward-only branch points at the source after the files can be downloaded and verified anonymously. Resolving that branch once per installation keeps the version, image and checksum together even when two builds share a Cargo version.

Publishing every main build as the latest versioned release would also change what existing desktop installations receive through their updater. Keeping each main preview separately costs release storage and lets the installer identify the exact build without a version bump.
