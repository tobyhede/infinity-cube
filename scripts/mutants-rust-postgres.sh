#!/bin/sh
# Runs cargo-mutants over the Rust PostgreSQL store as `.cargo/mutants.toml`
# configures it, at the one cargo-mutants version its record
# (`.scratch/mutation-testing/rust-postgresql-store.md`) was made with. A local
# diagnostic, never a CI check. With `mise` on the PATH it runs that version
# through `mise exec`, and stops with mise's own error when mise cannot; without
# it, it refuses any `cargo mutants` that does not report that version.
# Arguments are passed on to `cargo mutants`, for example `-F <regex>` to run
# some mutants only.
set -eu

version=27.1.0

# From the repository root before anything runs, so that neither mise nor
# cargo reads the caller's directory's configuration, and cargo-mutants finds
# `.cargo/mutants.toml`.
cd "$(dirname "$0")/.."

if command -v mise >/dev/null 2>&1; then
  mutants() {
    mise exec "cargo:cargo-mutants@$version" -- cargo mutants "$@"
  }
  if ! found="$(mutants --version)"; then
    echo "error: mise could not run cargo-mutants $version; its error is above." >&2
    exit 1
  fi
  if [ "$found" != "cargo-mutants $version" ]; then
    echo "error: mise exec ran a cargo-mutants reporting '$found', not cargo-mutants $version." >&2
    exit 1
  fi
else
  mutants() {
    cargo mutants "$@"
  }
  found="$(mutants --version 2>/dev/null || true)"
  if [ "$found" != "cargo-mutants $version" ]; then
    echo "error: needs cargo-mutants $version, found '${found:-none}'." >&2
    echo "Install it with: cargo install cargo-mutants --locked --version $version" >&2
    exit 1
  fi
fi

: "${INFINITY_CUBE_POSTGRES_TEST_URL:?names no PostgreSQL server whose role may create databases and roles}"

CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_INCREMENTAL=0 \
  mutants --in-place --minimum-test-timeout 240 "$@"
