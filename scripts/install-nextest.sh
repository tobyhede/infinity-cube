#!/usr/bin/env bash
# Install the pinned Nextest binary on a GitHub Actions runner.
set -euo pipefail

version=${1:?Nextest version required}
destination=${2:?installation directory required}

# SHA-256 digests of the upstream release archives. Update both with the CI pin.
case "$version:$(uname -s):$(uname -m)" in
  0.9.152:Linux:x86_64)
    target=x86_64-unknown-linux-musl
    sha256=521c5f790ed07ee69d0a88403d9d86a8c8ab27977f12fc73f22aa4e7e14a0f71
    binary=cargo-nextest
    ;;
  0.9.152:MINGW*:x86_64)
    target=x86_64-pc-windows-msvc
    sha256=0384fc89a5a547d4fd5e183fcc101d31dba2837feafd8e64d5ea003a0ddb1941
    binary=cargo-nextest.exe
    ;;
  *)
    echo "No pinned Nextest archive for $version on $(uname -sm)" >&2
    exit 1
    ;;
esac

installed_version() {
  "$1" --version | awk 'NR == 1 { print $2 }'
}

if [[ -x "$destination/$binary" ]] &&
   [[ $(installed_version "$destination/$binary") == "$version" ]]; then
  exit 0
fi

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
archive=cargo-nextest-$version-$target.tar.gz
curl --fail --silent --show-error --location --retry 3 --output "$scratch/$archive" \
  "https://github.com/nextest-rs/nextest/releases/download/cargo-nextest-$version/$archive"
(cd "$scratch" && printf '%s  %s\n' "$sha256" "$archive" | sha256sum --check)
tar -xzf "$scratch/$archive" -C "$scratch" "$binary"
[[ $(installed_version "$scratch/$binary") == "$version" ]]
mkdir -p "$destination"
install -m 0755 "$scratch/$binary" "$destination/$binary"
