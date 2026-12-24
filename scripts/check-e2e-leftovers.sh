#!/bin/sh
# Fails when a `pnpm e2e` run left an `infinity-cube` process or an
# `infinity-cube-e2e-*` or `infinity-cube-dev-*` temporary directory behind
# (Storage ST-132, ST-133). CI's `e2e`
# shards run it after the suite, failed tests included.
#
# Usage: check-e2e-leftovers.sh [proc-root] [temp-root]
#
# Processes are read straight from `/proc` rather than through `pgrep`: the
# Playwright image need not ship procps, and a missing command in an `if`
# condition is false rather than an error, so the check would pass whatever
# was left.
set -eu

proc_root="${1:-/proc}"
temp_root="${2:-${TMPDIR:-/tmp}}"

if [ ! -d "$proc_root" ]; then
  echo "No process table at $proc_root" >&2
  exit 2
fi

hosts=""
for cmdline in "$proc_root"/[0-9]*/cmdline; do
  [ -r "$cmdline" ] || continue
  # NUL-separated arguments; a process may exit between the glob and the read.
  args="$(tr '\000' ' ' <"$cmdline" 2>/dev/null)" || continue
  case "$args" in
    *target/debug/infinity-cube*)
      pid="${cmdline%/cmdline}"
      hosts="${hosts}${pid##*/} ${args}
"
      ;;
  esac
done
if [ -n "$hosts" ]; then
  echo "A Rust host outlived the run:"
  printf '%s' "$hosts"
  exit 1
fi

left="$(find "$temp_root" -maxdepth 1 \( -name 'infinity-cube-e2e-*' -o -name 'infinity-cube-dev-*' \))"
if [ -n "$left" ]; then
  echo "Temporary directories outlived the run:"
  echo "$left"
  exit 1
fi
