# The macOS installer replaces only the selected copy

Status: accepted
Date: 2026-12-01

The desktop installer puts InfinityCube in `~/Applications` by default. Each user can install and upgrade their own copy there. To share a copy across accounts, a user with write access to `/Applications` can set `INFINITY_CUBE_APP_DIR=/Applications`.

An upgrade may replace only the InfinityCube bundle at the selected destination. If that copy is running, the installer stops before replacing it and asks the user to quit that copy and retry. The user decides when to close their open Spaces. A running copy elsewhere does not block installation.

Removing another copy automatically could discard a build someone kept to open an older Space. People who keep multiple builds choose which copy to open or remove.
