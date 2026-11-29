#!/bin/sh
# Runs cargo-mutants over the Rust PostgreSQL store as `.cargo/mutants.toml`
# configures it, at the one cargo-mutants version its record
# (`.scratch/mutation-testing/rust-postgresql-store.md`) was made with. A local
# diagnostic, never a CI check. With `mise` on the PATH it runs that version
# through `mise exec`; without it, it refuses any `cargo mutants` that does not
# report that version. Arguments are passed on to `cargo mutants`, for
# example `-F <regex>` to run some mutants only.
set -eu

version=27.1.0

mutants() {
  if command -v mise >/dev/null 2>&1; then
    mise exec "cargo:cargo-mutants@$version" -- cargo mutants "$@"
  else
    cargo mutants "$@"
  fi
}

found="$(mutants --version 2>/dev/null || true)"
if [ "$found" != "cargo-mutants $version" ]; then
  echo "error: needs cargo-mutants $version, found '${found:-none}'." >&2
  echo "Install it with: cargo install cargo-mutants --locked --version $version" >&2
  exit 1
fi

: "${INFINITY_CUBE_POSTGRES_TEST_URL:?names no PostgreSQL server whose role may create databases and roles}"

cd "$(dirname "$0")/.."
CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_INCREMENTAL=0 \
  mutants --in-place --minimum-test-timeout 240 "$@"
