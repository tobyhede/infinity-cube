# The install script installs the newest build of main

Status: accepted
Date: 2026-12-01
Related: 0166, 0169

ADR 0169 made each preview build a tagged release that a person publishes, and the install script installed the newest of those. Only one was ever published, on 2026-11-22, so the README's install command kept installing that build after `main` moved on, including the Start window it lacked. People trying InfinityCube expect the README's command to install what `main` holds.

## The decision

- **Each build of `main` that CI passes replaces a pre-release tagged `preview`**, holding that commit's desktop disk image, CLI archives and `SHA256SUMS`. The Release workflow does this with no person's click.
- **The install script installs from `preview` when `INFINITY_CUBE_VERSION` is unset**, reading the build's version from its `SHA256SUMS`. With `INFINITY_CUBE_VERSION`, it installs that tagged release, as before.
- **Tagged releases and the updater stay as 0169 decides.** `preview` is a pre-release, so it is never `releases/latest` and no installed application is offered it. A build from `main` carries no updater; running the install command again updates it.

## Why

- **The README's command installs what the README describes.** A tagged release ages until someone remembers to cut one; `main` is what is documented and tested.
- **No API call picks the build.** The script reads a fixed address, so GitHub's limit of 60 unauthenticated API requests an hour no longer applies.

## Rejected

- **Keep tagged releases as the default and cut them more often.** It depends on a person remembering, which is how the README came to install a stale build.
- **Point the script at Actions artifacts.** They need a GitHub token to download and expire after three days.

## Consequences

- `release.yml` gains a `preview` job on builds of `main`; `release/install.sh` drops the GitHub API lookup.
- A build from `main` may share its version with a tagged release; its release title names the commit.
- Storage ST-129 and ST-130 restate this at the next refresh.
