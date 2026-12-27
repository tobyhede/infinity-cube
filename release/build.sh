#!/bin/sh
# Its single-quoted backticks are Markdown, not command substitution.
# shellcheck disable=SC2016
# Builds a preview build of the `infinity-cube` CLI (ADR 0166) from a clean
# checkout: the browser application, the release binary embedding it, a smoke
# test of that binary, and the archive the release attaches, with a
# `SHA256SUMS` beside it. Each build job of .github/workflows/release.yml runs
# this script, so a build made here is made the same way as CI's.
#
#   pnpm release:build                  # this machine's platform
#   pnpm release:build --target <triple>
#   pnpm release:build --desktop        # the desktop application, on macOS
#   sh release/build.sh [--desktop] [--target <triple>] [--out <dir>]
#
# The target defaults to the one release/install.sh installs on this machine:
# `<arch>-unknown-linux-musl` on Linux (which needs `musl-gcc`, from Debian's
# and Ubuntu's `musl-tools`) and `<arch>-apple-darwin` on macOS. The archive
# lands in `target/preview-build/`, or `--out`, and installs with
#
#   INFINITY_CUBE_DOWNLOAD_URL=file://<out> INFINITY_CUBE_VERSION=v<version> sh release/install.sh --cli
#
# `--desktop` builds the desktop application (rust-host issue 06) instead,
# on macOS only: an ad-hoc signed `InfinityCube-<version>-<target>.dmg`, opened
# once on this machine with a Space, and, when `TAURI_SIGNING_PRIVATE_KEY`
# (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) hold the updater's key, the signed
# `InfinityCube-<version>-<target>.app.tar.gz` the updater installs and the
# `latest.json` that offers it. `INFINITY_CUBE_SCREENSHOT` names a PNG file
# the screen is captured to while that Space is open.
#
# It needs Node and pnpm at the versions `mise.toml` pins, however they are
# installed (`mise install` is one way; the script does not need mise), and
# rustup, which installs the toolchain `rust-toolchain.toml` pins on first use.
# It reads the Node version from `.node-version`, which a unit test holds equal
# to `mise.toml`, so it needs no TOML parser. It stops on a Node older than
# that, which `pnpm install` would refuse (`engine-strict=true` in `.npmrc`),
# and only warns on a newer one.
# `INFINITY_CUBE_COMMIT` names the commit `--version` reports (default: the
# checkout's HEAD), and `GITHUB_REPOSITORY` the repository the packed README
# installs from (default: tobyhede/infinity-cube).
# `INFINITY_CUBE_MAIN_BUILD=1` makes a build for testing from main, not for
# publication. It disables the desktop updater and gives the CLI archive
# instructions for using the binary already in the archive.

set -eu
# A set CDPATH makes `cd` print the directory it moves to, which the
# command substitutions below would capture.
unset CDPATH

say() { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
fail() {
	printf 'release/build.sh: %s\n' "$*" >&2
	exit 1
}
need() { command -v "$1" >/dev/null 2>&1 || fail "$1 is not on PATH; $2"; }

trim_version() {
	text="${1#"${1%%[![:space:]]*}"}"
	say "${text%"${text##*[![:space:]]}"}"
}

# Print `X Y Z` for a release, with missing components set to zero. Limit each
# component to nine digits so awk and the shell compare the integers exactly.
version_numbers() {
	case "$1" in *[[:space:]]*) return 1 ;; esac
	numbers="${1%%+*}"
	case "$numbers" in
	'' | *[!0-9.]* | .* | *. | *..* | *.*.*.*) return 1 ;;
	esac
	printf '%s\n' "$numbers" | awk -F. '{
		if (length($1) > 9 || length($2) > 9 || length($3) > 9) exit 1
		printf "%d %d %d\n", $1, $2, $3
	}'
}

# The pin must be a release. Ignore build metadata and compare the numbers
# first. A pre-release with the same numbers as the pin counts as older.
node_version_order() {
	have="${1#v}"
	want="${2#v}"
	want_numbers="$(version_numbers "$want")" ||
		fail ".node-version must name a stable Node version such as 26.8.1, but it reads '$2'"

	case "$have" in *[[:space:]]*) say older; return ;; esac
	have="${have%%+*}"
	have_pre=0
	case "$have" in *-*) have_pre=1 have="${have%%-*}" ;; esac
	have_numbers="$(version_numbers "$have")" || { say older; return; }
	# shellcheck disable=SC2086 # split into the three numbers
	set -- $have_numbers $want_numbers
	for want_number in "$4" "$5" "$6"; do
		if [ "$1" -lt "$want_number" ]; then
			say older
			return
		elif [ "$1" -gt "$want_number" ]; then
			say newer
			return
		fi
		shift
	done
	if [ "$have_pre" = 1 ]; then say older; else say same; fi
}

default_target() {
	arch="$(uname -m)"
	case "$(uname -s)" in
	Linux)
		case "$arch" in
		x86_64 | amd64) say x86_64-unknown-linux-musl ;;
		aarch64 | arm64) say aarch64-unknown-linux-musl ;;
		*) fail "there is no preview build for Linux on $arch; pass --target" ;;
		esac
		;;
	Darwin)
		# As release/install.sh does: a shell running under Rosetta reports
		# x86_64 on Apple silicon, where the arm64 build is the one installed.
		if [ "$arch" = x86_64 ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ]; then
			arch=arm64
		fi
		case "$arch" in
		arm64 | aarch64) say aarch64-apple-darwin ;;
		x86_64) say x86_64-apple-darwin ;;
		*) fail "there is no preview build for macOS on $arch; pass --target" ;;
		esac
		;;
	*) fail "there is no preview build for $(uname -s); pass --target" ;;
	esac
}

sha256() {
	if command -v sha256sum >/dev/null 2>&1; then
		sha256sum "$1"
	else
		shasum -a 256 "$1"
	fi
}

script="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
root="$(dirname "$(dirname "$script")")"

target=""
out=""
desktop=0
while [ $# -gt 0 ]; do
	case "$1" in
	--target)
		[ $# -ge 2 ] || fail "--target needs a target triple"
		target="$2"
		shift 2
		;;
	--desktop)
		desktop=1
		shift
		;;
	--out)
		[ $# -ge 2 ] || fail "--out needs a directory"
		out="$2"
		shift 2
		;;
	-h | --help)
		sed -n '4,/^$/s/^# \{0,1\}//p' "$script"
		exit 0
		;;
	*) fail "unknown argument $1 (try --help)" ;;
	esac
done

# An explicit --target builds on a machine with no preview build of its own,
# with no smoke test; without one, such a machine is refused.
if [ -n "$target" ]; then
	native="$(default_target 2>/dev/null)" || native=""
else
	target="$(default_target)"
	native="$target"
fi
case "$desktop:$target" in
1:*-apple-darwin | 0:*) ;;
*) fail "the desktop application is built for macOS only, not $target; Linux and Windows are rust-host issues 23 and 22" ;;
esac
# A relative --out is relative to where the script was run from.
[ -n "$out" ] || out="$root/target/preview-build"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
cd "$root"

wanted_node="$(cat .node-version)"
wanted_node="$(trim_version "$wanted_node")"
need node "install the Node version mise.toml pins ($wanted_node), with mise install or otherwise"
need pnpm "install the pnpm version mise.toml pins, with mise install or otherwise"
need cargo "install rustup from https://rustup.rs"
case "$target" in
*-linux-musl)
	need musl-gcc "install musl-tools (apt-get install musl-tools), or pass another --target"
	;;
esac

running_node="$(node --version)"
running_node="$(trim_version "$running_node")"
node_order="$(node_version_order "$running_node" "$wanted_node")"
case "$node_order" in
older)
	fail "Node is $running_node, but mise.toml pins $wanted_node (read from .node-version), and pnpm refuses an older Node; install the pinned Node, with mise install or otherwise"
	;;
newer)
	say "release/build.sh: Node is $running_node; mise.toml pins $wanted_node, which CI uses" >&2
	;;
esac

version="$(sed -n '/^\[workspace.package\]/,/^\[/s/^version = "\(.*\)"$/\1/p' Cargo.toml)"
[ -n "$version" ] || fail "no version in Cargo.toml's [workspace.package]"
commit="${INFINITY_CUBE_COMMIT:-$(git rev-parse HEAD 2>/dev/null || say unknown)}"
repository="${GITHUB_REPOSITORY:-tobyhede/infinity-cube}"
main_build="${INFINITY_CUBE_MAIN_BUILD:-0}"
if [ "$desktop" = 1 ]; then
	name="InfinityCube-$version-$target"
else
	name="infinity-cube-$version-$target"
fi
say "Building $name (commit $commit) into $out"

step "Installing JavaScript dependencies"
pnpm install --frozen-lockfile

step "Building the browser application the binary embeds"
pnpm --filter @project/app exec vite build
if [ "$desktop" = 1 ]; then
	step "Building the desktop shell's own pages (the Start window, the close question)"
	pnpm --filter @project/app desktop-shell:build
fi

if command -v rustup >/dev/null 2>&1; then
	rustup toolchain install
	rustup target add "$target"
fi
# Named explicitly so what is packed is what was just built, wherever
# CARGO_TARGET_DIR points.
target_dir="${CARGO_TARGET_DIR:-$root/target}"

smoke=""
stage=""
mounted=""
cleanup() {
	if [ -n "$mounted" ]; then
		hdiutil detach "$mounted" >/dev/null || return
	fi
	rm -rf "$smoke" "$stage"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

# Curl applies globbing to file URLs. Percent-encode every byte except
# letters, digits, slashes, hyphens, dots, underscores and tildes.
url_path() {
	printf '%s' "$1" | LC_ALL=C awk '
		BEGIN { for (i = 1; i < 256; i++) code[sprintf("%c", i)] = i }
		{
			if (NR > 1) printf "%%0A"
			for (i = 1; i <= length($0); i++) {
				c = substr($0, i, 1)
				if (c ~ /[A-Za-z0-9\/._~-]/) printf "%s", c
				else printf "%%%02X", code[c]
			}
		}'
}

# Every archive and bundle in the folder, so one built earlier for another
# target or version still installs from it.
write_sums() {
	(
		cd "$1"
		for packed in infinity-cube-*.tar.gz InfinityCube-*.dmg InfinityCube-*.app.tar.gz; do
			if [ -e "$packed" ]; then
				sha256 "$packed"
			fi
		done >SHA256SUMS
	)
}

if [ "$desktop" = 1 ]; then
	step "Building the desktop application for $target"
	set -- --target "$target" --bundles app,dmg
	sign_update=0
	if [ "$main_build" = 1 ]; then
		# A build from main can share its version with a published preview.
		# Leave updates to the published app so equality cannot hide it.
		set -- "$@" --config '{"plugins":{"updater":null}}'
	elif [ -n "${TAURI_SIGNING_PRIVATE_KEY:-}" ]; then
		sign_update=1
		set -- "$@" --config '{"bundle":{"createUpdaterArtifacts":true}}'
	else
		say "TAURI_SIGNING_PRIVATE_KEY is not set, so no signed update is made"
	fi
	# About names the commit, as the binary's `--version` does.
	CARGO_TARGET_DIR="$target_dir" INFINITY_CUBE_COMMIT="$commit" \
		pnpm --filter @project/desktop exec tauri build "$@"
	bundle="$target_dir/$target/release/bundle"
	app="$bundle/macos/InfinityCube.app"
	[ -d "$app" ] || fail "tauri build made no $app"
	dmg="$(find "$bundle/dmg" -name "InfinityCube_${version}_*.dmg" | head -n 1)"
	[ -n "$dmg" ] || fail "tauri build made no InfinityCube_${version}_*.dmg in $bundle/dmg"
	shown="$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist")"
	[ "$shown" = "$version" ] || fail "the application names version $shown, not $version"
	# The oldest macOS whose own WebKit can run the application (UI-110). The
	# configuration declares it, and the bundle's property list is what macOS
	# reads before it opens the application.
	minimum="$(sed -n 's/^ *"minimumSystemVersion": "\(.*\)",*$/\1/p' packages/desktop/src-tauri/tauri.conf.json)"
	[ -n "$minimum" ] || fail "packages/desktop/src-tauri/tauri.conf.json declares no minimumSystemVersion"
	declared="$(/usr/libexec/PlistBuddy -c 'Print LSMinimumSystemVersion' "$app/Contents/Info.plist")"
	[ "$declared" = "$minimum" ] || fail "the application declares macOS $declared as its minimum, not $minimum"

	if [ "$target" = "$native" ]; then
		step "Installing the desktop application and opening a Space"
		smoke="$(mktemp -d "${TMPDIR:-/tmp}/infinity-cube-smoke.XXXXXX")"
		# Tauri needs the executable's path to contain no symlinks.
		# macOS's temporary directory can be under /var, a link to /private/var.
		smoke="$(cd "$smoke" && pwd -P)"
		if [ "$target" = aarch64-apple-darwin ]; then
			# Give the installer the files it expects without publishing
			# the disk image before the smoke test passes.
			smoke_release="$smoke/release"
			mkdir "$smoke_release"
			cp "$dmg" "$smoke_release/$name.dmg"
			write_sums "$smoke_release"
			for install in first replacement; do
				say "Checking the $install install"
				HOME="$smoke" INFINITY_CUBE_APP_DIR="$smoke/Applications" INFINITY_CUBE_DOWNLOAD_URL="file://$(url_path "$smoke_release")" INFINITY_CUBE_VERSION="v$version" \
					sh release/install.sh
			done
			installed_app="$smoke/Applications/InfinityCube.app"
		else
			# The public installer offers the CLI on Intel. Copy the
			# desktop app from its disk image to smoke-test a local build.
			mountpoint="$smoke/volume"
			hdiutil attach -nobrowse -readonly -mountpoint "$mountpoint" "$dmg" >/dev/null
			mounted="$mountpoint"
			installed_app="$smoke/InfinityCube.app"
			cp -R "$mounted/InfinityCube.app" "$installed_app"
			hdiutil detach "$mounted" >/dev/null
			mounted=""
		fi
		codesign --verify --deep --strict "$installed_app"
		bundle_executable="$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$installed_app/Contents/Info.plist")"
		executable="$installed_app/Contents/MacOS/$bundle_executable"
		cp -R conformance/init/expected "$smoke/space"
		"$executable" "$smoke/space" >"$smoke/log" 2>&1 &
		pid=$!
		waited=0
		# The host takes the Space directory's lock before Import (ST-124).
		# The lock file shows that the bundled host started on this Space.
		until [ -e "$smoke/space/.infinity-cube.lock" ]; do
			if ! kill -0 "$pid" 2>/dev/null; then
				cat "$smoke/log" >&2
				fail "the desktop application exited before opening the Space"
			fi
			if [ "$waited" -ge 60 ]; then
				if [ -n "${INFINITY_CUBE_SCREENSHOT:-}" ]; then
					screencapture -x "$INFINITY_CUBE_SCREENSHOT" || true
				fi
				kill "$pid"
				cat "$smoke/log" >&2
				find "$installed_app/Contents/Resources" | head -n 40 >&2
				fail "the desktop application did not open the Space within 60 seconds"
			fi
			sleep 1
			waited=$((waited + 1))
		done
		say "It opened the Space after ${waited}s"
		if [ -n "${INFINITY_CUBE_SCREENSHOT:-}" ]; then
			sleep 5
			screencapture -x "$INFINITY_CUBE_SCREENSHOT"
		fi
		kill -0 "$pid" 2>/dev/null || fail "the desktop application exited after opening the Space"
		kill "$pid"
		wait "$pid" 2>/dev/null || true
	else
		say "$target is not this machine's target (${native:-none}), so the application is not opened"
	fi

	step "Packing $name"
	cp "$dmg" "$out/$name.dmg"
	if [ "$sign_update" = 1 ]; then
		[ -f "$bundle/macos/InfinityCube.app.tar.gz.sig" ] || fail "Tauri did not make a signed desktop update"
		cp "$bundle/macos/InfinityCube.app.tar.gz" "$out/$name.app.tar.gz"
		cp "$bundle/macos/InfinityCube.app.tar.gz.sig" "$out/$name.app.tar.gz.sig"
		case "$target" in
		aarch64-*) platform=darwin-aarch64 ;;
		*) platform=darwin-x86_64 ;;
		esac
		# The updater's static manifest (rust-host issue 06): the release
		# attaches it, and publishing the release makes it the one the
		# endpoint in tauri.conf.json serves.
		cat >"$out/latest.json" <<EOF
{
  "version": "$version",
  "notes": "InfinityCube $version (preview)",
  "pub_date": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "platforms": {
    "$platform": {
      "signature": "$(cat "$out/$name.app.tar.gz.sig")",
      "url": "https://github.com/$repository/releases/download/v$version/$name.app.tar.gz"
    }
  }
}
EOF
	fi
	write_sums "$out"
	step "Built $out/$name.dmg"
	cat "$out/SHA256SUMS"
	exit 0
fi

step "Building the release binary for $target"
INFINITY_CUBE_BUILT_APPLICATION=packages/app/dist \
	INFINITY_CUBE_COMMIT="$commit" \
	cargo build --release --locked -p infinity-cube --target "$target" --target-dir "$target_dir"
binary="$target_dir/$target/release/infinity-cube"

# The binary that ships, run once: it names its version, writes a new Space,
# and checks it. A binary built for another machine's target is not run.
if [ "$target" = "$native" ]; then
	step "Smoke-testing the release binary"
	shown="$("$binary" --version)"
	say "$shown"
	case "$shown" in
	"infinity-cube $version ("*) ;;
	*) fail "--version printed '$shown'" ;;
	esac
	smoke="$(mktemp -d "${TMPDIR:-/tmp}/infinity-cube-smoke.XXXXXX")"
	"$binary" init "$smoke/space"
	"$binary" check "$smoke/space"
else
	say "$target is not this machine's target (${native:-none}), so the binary is not smoke-tested"
fi

step "Packing $name.tar.gz"
stage="$(mktemp -d "${TMPDIR:-/tmp}/infinity-cube-stage.XXXXXX")"
mkdir "$stage/$name"
cp "$binary" LICENSE-MIT LICENSE-APACHE "$stage/$name/"
if [ "$main_build" = 1 ]; then
	# The workspace version does not identify a release for this commit.
	cat >"$stage/$name/README.md" <<'EOF'
# InfinityCube build from main

This archive is for testing. It is not a published preview.
Run the binary included in the archive. It makes no compatibility promise.
Use the same build to reopen a Space it writes.
`./infinity-cube --version` shows its version and commit.

On macOS, if the system quarantines the downloaded binary, run
`xattr -d com.apple.quarantine infinity-cube` from the extracted folder.

From that folder, make a new Space and run it:

```sh
./infinity-cube init my-space
./infinity-cube run my-space
```

Your browser opens the Space. Stop the run with Ctrl-C to write any pending edits.
EOF
else
	# A published preview's packed README installs that build, not the
	# newest one (ADR 0166). The README on GitHub installs the newest.
	sed \
		-e "s#from the newest published preview build#from this preview build, v$version#" \
		-e "s#https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | sh#https://github.com/$repository/releases/download/v$version/install.sh | INFINITY_CUBE_VERSION=v$version sh#" \
		-e 's#^Set `INFINITY_CUBE_VERSION` (say `v0.1.0-preview.1`) on `sh` to install a particular build, and#Change `INFINITY_CUBE_VERSION` to install another build (leave it out for the newest), and set#' \
		release/README.md >"$stage/$name/README.md"
	for expected in "from this preview build, v$version" "INFINITY_CUBE_VERSION=v$version sh" 'Change `INFINITY_CUBE_VERSION` to install another build'; do
		grep -qF "$expected" "$stage/$name/README.md" ||
			fail "the packed README does not say '$expected'; release/README.md no longer holds the text this script rewrites"
	done
fi
archive="$out/$name.tar.gz"
tar -C "$stage" -czf "$archive" "$name"
write_sums "$out"

step "Built $archive"
cat "$out/SHA256SUMS"
say "Install it here with:"
# Quote both values for the shell, including any single quote they contain.
quote() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }
url="file://$(url_path "$out")"
say "  INFINITY_CUBE_DOWNLOAD_URL=$(quote "$url") INFINITY_CUBE_VERSION=v$version sh $(quote "$root/release/install.sh") --cli"
