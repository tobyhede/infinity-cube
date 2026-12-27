#!/bin/sh
# Installs the InfinityCube desktop preview on Apple silicon:
#
#   curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | sh
#
# Open InfinityCube from Applications when the install finishes.
# Pass --cli (pipe to sh -s -- --cli) for the command-line build.
# Both modes check the download against the release's SHA256SUMS.
#
# Settings, all optional:
#   INFINITY_CUBE_VERSION       the release to install, `v0.1.0-preview.1` or
#                               `0.1.0-preview.1`; a desktop build from main or the newest
#                               versioned CLI release when unset
#   INFINITY_CUBE_APP_DIR       where the desktop app goes; ~/Applications when unset
#   INFINITY_CUBE_INSTALL_DIR   where --cli puts the binary; ~/.local/bin when unset
#   INFINITY_CUBE_REPO          the GitHub repository; tobyhede/infinity-cube
#   INFINITY_CUBE_DOWNLOAD_URL  the URL holding the archive and SHA256SUMS,
#                               in place of the release's; it needs
#                               INFINITY_CUBE_VERSION. The release workflow
#                               tests this script with a file:// URL.
#
# Uninstall by removing the installed app or CLI binary.

# Everything runs from main, called on the last line, so a download cut off
# part-way through runs nothing.

set -eu

say() {
	printf '%s\n' "$*"
}

fail() {
	printf 'infinity-cube install: %s\n' "$*" >&2
	exit 1
}

need() {
	command -v "$1" >/dev/null 2>&1 || fail "this script needs $1, which is not on PATH"
}

quote() {
	printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

offer_cli() {
	settings=""
	if [ -n "$requested" ]; then
		settings="INFINITY_CUBE_VERSION=$(quote "$requested") "
	fi
	if [ -n "${INFINITY_CUBE_REPO:-}" ]; then
		settings="${settings}INFINITY_CUBE_REPO=$(quote "$repo") "
	fi
	if [ -n "$download_url" ]; then
		settings="${settings}INFINITY_CUBE_DOWNLOAD_URL=$(quote "$download_url") "
	fi
	fail "the desktop preview requires a Mac with Apple silicon. For the CLI, run:
  curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | ${settings}sh -s -- --cli"
}

# The Rust target an archive is named for.
detect_target() {
	os="$(uname -s)"
	arch="$(uname -m)"
	case "$os" in
	Linux)
		case "$arch" in
		x86_64 | amd64) say x86_64-unknown-linux-musl ;;
		aarch64 | arm64) say aarch64-unknown-linux-musl ;;
		*) fail "there is no preview build for Linux on $arch" ;;
		esac
		;;
	Darwin)
		# A shell running under Rosetta reports x86_64 on Apple silicon; the
		# arm64 build is the one to install there.
		if [ "$arch" = x86_64 ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ]; then
			arch=arm64
		fi
		case "$arch" in
		arm64 | aarch64) say aarch64-apple-darwin ;;
		x86_64) say x86_64-apple-darwin ;;
		*) fail "there is no preview build for macOS on $arch" ;;
		esac
		;;
	MINGW* | MSYS* | CYGWIN* | Windows_NT)
		fail "there is no preview build for Windows yet"
		;;
	*)
		fail "there is no preview build for $os"
		;;
	esac
}

request() {
	protocols="$1"
	shift
	curl --proto "$protocols" --proto-redir '=https' --tlsv1.2 -sSL "$@"
}

# fetch <url> <file>
fetch() {
	request '=https,file' -f "$1" -o "$2"
}

release_lookup_failed() {
	fail "could not ask GitHub for $1's releases. GitHub allows 60 unauthenticated API requests an hour from one address; set INFINITY_CUBE_VERSION to install a tagged release"
}

# header <name> <file>: the value of the last header matching the name, a sed
# pattern, or nothing.
header() {
	LC_ALL=C tr -cd '[:print:]\n' < "$2" | LC_ALL=C sed -n "s/^$1: *\(.*[^ ]\) *\$/\1/p" | tail -n 1
}

# utc_time <epoch seconds>: that time in UTC, or a failure without a number,
# which BSD date would read as 1970. BSD date, which macOS ships, reads the
# seconds from -r; GNU date reads them from -d.
utc_time() {
	case "$1" in *[!0-9]* | '') return 1 ;; esac
	date -u -r "$1" '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null ||
		date -u -d "@$1" '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null
}

# refusal <status> <body> <headers>: the status, with what the server said about
# it (a page's title, or else its text) and when it says to try again.
refusal() {
	said="HTTP $1"
	if [ -s "$2" ]; then
		reason="$(LC_ALL=C tr -cs '[:print:]' ' ' < "$2" |
			LC_ALL=C sed -e 's|.*<title>\([^<]*\)</title>.*|\1|' -e 's/<[^>]*>/ /g' -e 's/  */ /g' -e 's/^ //' -e 's/ $//' | cut -c 1-200)"
		[ -z "$reason" ] || said="$said: $reason"
	fi
	if [ -s "$3" ]; then
		# Retry-After holds either seconds or a date.
		delay="$(header '[Rr]etry-[Aa]fter' "$3")"
		case "$delay" in
		'')
			if [ "$(header '[Xx]-[Rr]ate[Ll]imit-[Rr]emaining' "$3")" = 0 ]; then
				resets="$(utc_time "$(header '[Xx]-[Rr]ate[Ll]imit-[Rr]eset' "$3")")" || resets=""
				[ -z "$resets" ] || said="$said; the limit resets at $resets"
			fi
			;;
		*[!0-9]*) said="$said; retry after $delay" ;;
		*) said="$said; retry after $delay seconds" ;;
		esac
	fi
	say "$said"
}

# Anonymous release listings omit drafts but include versioned prereleases.
# Usually the first page contains one. When main previews fill it, look up
# only version tags and compare publication dates; a bare tag has no release.
latest_tag() {
	api="https://api.github.com/repos/$1"
	fetch "$api/releases?per_page=100" "$2/releases.json" || release_lookup_failed "$1"
	tag="$(grep -o '"tag_name" *: *"v[^"]*"' "$2/releases.json" | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/')"
	if [ -n "$tag" ]; then
		say "$tag"
		return
	fi
	fetch "$api/git/matching-refs/tags/v" "$2/refs.json" || release_lookup_failed "$1"
	grep -o '"ref" *: *"refs/tags/v[[:alnum:].+-]*"' "$2/refs.json" | sed 's|.*refs/tags/||;s/"$//' > "$2/tags"
	: > "$2/published"
	while IFS= read -r tag; do
		status="$(request '=https' \
			-o "$2/release.json" -w '%{http_code}' "$api/releases/tags/$tag")" || release_lookup_failed "$1"
		case "$status" in
		200)
			published="$(grep -o '"published_at" *: *"[0-9T:Z-]*"' "$2/release.json" | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/')"
			[ -n "$published" ] || release_lookup_failed "$1"
			printf '%s %s\n' "$published" "$tag" >> "$2/published"
			;;
		404) ;;
		*) release_lookup_failed "$1" ;;
		esac
	done < "$2/tags"
	[ -s "$2/published" ] || fail "$1 has no published versioned release"
	LC_ALL=C sort -r "$2/published" | head -n 1 | cut -d ' ' -f 2
}

sha256_of() {
	if command -v sha256sum >/dev/null 2>&1; then
		sha256sum "$1" | cut -d ' ' -f 1
	elif command -v shasum >/dev/null 2>&1; then
		shasum -a 256 "$1" | cut -d ' ' -f 1
	else
		fail "this script needs sha256sum or shasum to check the download"
	fi
}

download_checked() {
	fetch "$download_url/$archive" "$work/$archive" ||
		fail "could not download $download_url/$archive; release $tag may have no build for $target"
	fetch "$download_url/SHA256SUMS" "$work/SHA256SUMS" ||
		fail "could not download $download_url/SHA256SUMS"

	expected="$(awk -v file="$archive" '$2 == file || $2 == "*" file { print $1 }' "$work/SHA256SUMS")"
	[ -n "$expected" ] || fail "SHA256SUMS lists no $archive"
	actual="$(sha256_of "$work/$archive")"
	[ "$actual" = "$expected" ] ||
		fail "$archive does not match SHA256SUMS (expected $expected, got $actual); nothing was installed"

}

cleanup() {
	if [ -n "$desktop_stage" ]; then
		if [ -d "$desktop_stage/previous.app" ] && [ ! -e "$destination" ]; then
			mv "$desktop_stage/previous.app" "$destination" || {
				say "Your previous app is at $desktop_stage/previous.app" >&2
				return 1
			}
		fi
		rm -rf "$desktop_stage"
	fi
	[ -z "$staged" ] || rm -f "$staged"
	if [ -n "$mounted" ]; then
		hdiutil detach "$mounted" >/dev/null || return 1
	fi
	rm -rf "$work"
}

install_desktop() {
	archive="InfinityCube-$version-$target.dmg"
	say "Installing InfinityCube ${preview_label:-$version} for Apple silicon"
	download_checked

	volume="$work/volume"
	hdiutil attach -nobrowse -readonly -mountpoint "$volume" "$work/$archive" >/dev/null ||
		fail "could not open $archive"
	mounted="$volume"
	install_dir="${INFINITY_CUBE_APP_DIR:-${HOME:?HOME is not set}/Applications}"
	mkdir -p "$install_dir" 2>/dev/null || fail "could not create $install_dir"
	[ -w "$install_dir" ] ||
		fail "cannot write to $install_dir. Run this from an administrator account, or set INFINITY_CUBE_APP_DIR to a folder you can write to"
	install_dir="$(CDPATH="" cd -- "$install_dir" && pwd)"
	destination="$install_dir/InfinityCube.app"
	stage_dir="$install_dir/.infinity-cube-install"
	if ! mkdir "$stage_dir"; then
		if [ -d "$stage_dir" ]; then
			if [ -d "$stage_dir/previous.app" ]; then
				fail "another install may be using $stage_dir. Once no other install is running, if $destination is missing, move $stage_dir/previous.app to $destination. Then move the remaining staging folder aside and retry"
			fi
			fail "another install may be using $stage_dir. Once no other install is running, move the folder aside if it remains, then retry"
		fi
		fail "could not reserve $stage_dir for this install"
	fi
	desktop_stage="$stage_dir"
	new_app="$desktop_stage/InfinityCube.app"
	ditto "$volume/InfinityCube.app" "$new_app" || fail "could not copy InfinityCube from $archive"
	hdiutil detach "$mounted" >/dev/null || fail "could not eject $archive"
	mounted=""
	codesign --verify --deep --strict "$new_app" || fail "could not verify InfinityCube's code signature"
	minimum="$(plutil -extract LSMinimumSystemVersion raw -o - "$new_app/Contents/Info.plist")" ||
		fail "could not read InfinityCube's minimum macOS version"
	current="$(sw_vers -productVersion)" || fail "could not read this Mac's system version"
	if ! awk -v current="$current" -v minimum="$minimum" 'BEGIN {
		if (current !~ /^[0-9]+([.][0-9]+)*$/ || minimum !~ /^[0-9]+([.][0-9]+)*$/) exit 1
		current_count = split(current, have, ".")
		minimum_count = split(minimum, need, ".")
		for (i = 1; i <= current_count || i <= minimum_count; i++) {
			if (have[i] + 0 != need[i] + 0) exit (have[i] + 0 < need[i] + 0)
		}
	}'; then
		fail "InfinityCube requires macOS $minimum or newer. This Mac runs macOS $current"
	fi
	if [ -L "$destination" ]; then
		fail "$destination is a symbolic link. Move it aside first"
	fi
	if [ -e "$destination" ]; then
		identifier="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$destination/Contents/Info.plist" 2>/dev/null)" ||
			fail "$destination already exists. Move it aside first"
		[ "$identifier" = dev.infinitycube.desktop ] ||
			fail "$destination belongs to another app. Move it aside first"
		check_running_destination
		# Renaming the previous bundle only needs access to its parent. Removing
		# it after replacement also needs access to the directories inside it.
		uid="$(id -u)"
		owner_hint="Ask the owner of $destination to check its permissions and locked files, then upgrade it or move it aside"
		obstacle="$(find "$destination" \( ! -user "$uid" -o -flags +uchg,schg,uappnd,sappnd -o \
			\( -type d ! -exec test -w {} \; \) \) -print -quit)" ||
			fail "could not inspect $destination. $owner_hint"
		[ -z "$obstacle" ] || fail "cannot remove the previous app at $obstacle. $owner_hint"
		mv "$destination" "$desktop_stage/previous.app"
	fi
	mv "$new_app" "$destination"
	say "Installed InfinityCube $version to $destination"
	say "Open InfinityCube from $install_dir."
}

check_running_destination() {
	# macOS ps reports the executable path in comm, without its arguments.
	ps -axww -o comm= >"$work/executables" || fail "could not check whether $destination is running"
	while IFS= read -r executable; do
		case "$executable" in
		*/Contents/MacOS/*)
			# Compare bundle identity even through an aliased parent directory.
			# shellcheck disable=SC3013
			if [ "${executable%/Contents/MacOS/*}" -ef "$destination" ]; then
				fail "$destination is running. Quit InfinityCube and rerun this installer"
			fi
			;;
		esac
	done <"$work/executables"
}

install_cli() {
	name="infinity-cube-$version-$target"
	archive="$name.tar.gz"
	say "Installing infinity-cube $version for $target"
	download_checked
	install_dir="${INFINITY_CUBE_INSTALL_DIR:-${HOME:?HOME is not set}/.local/bin}"

	tar -xzf "$work/$archive" -C "$work"
	[ -f "$work/$name/infinity-cube" ] || fail "$archive holds no $name/infinity-cube"

	mkdir -p "$install_dir"
	# Absolute, so the folder named below and in the PATH line is the same
	# from any directory.
	install_dir="$(CDPATH="" cd -- "$install_dir" && pwd)"
	destination="$install_dir/infinity-cube"
	# mv would put the binary inside a directory of that name, not replace it.
	[ ! -d "$destination" ] ||
		fail "$destination is a directory; move it aside or set INFINITY_CUBE_INSTALL_DIR to another folder. Nothing was installed"
	previous=""
	if [ -x "$destination" ]; then
		previous="$("$destination" --version 2>/dev/null || true)"
	fi

	# Copied beside the destination, run, and only then renamed over it, so a
	# running copy is never written into, and a failed or interrupted install,
	# or a binary that does not run here, leaves the old one.
	staged="$install_dir/.infinity-cube.$$"
	cp "$work/$name/infinity-cube" "$staged"
	chmod 755 "$staged"
	if [ "$(uname -s)" = Darwin ]; then
		xattr -d com.apple.quarantine "$staged" 2>/dev/null || true
	fi
	installed="$("$staged" --version)" ||
		fail "the downloaded $name/infinity-cube does not run on this machine; nothing was installed"
	mv -f "$staged" "$destination"
	say "Installed $installed to $destination"

	if [ -n "$previous" ] && [ "$previous" != "$installed" ]; then
		say ""
		say "This replaced $previous. A preview build makes no compatibility promise,"
		say "so it may refuse a directory the previous build wrote: read that directory"
		say "with the build that wrote it, or recover it from git. To go back, run this"
		say "script again with INFINITY_CUBE_VERSION set to that build's version."
	fi

	case ":${PATH:-}:" in
	*":$install_dir:"*) ;;
	*)
		say ""
		say "$install_dir is not on your PATH. Add it by putting this line in your"
		say "shell's startup file (~/.zshrc, ~/.bashrc or ~/.profile), then open a new terminal:"
		say ""
		say "  export PATH=\"$install_dir:\$PATH\""
		;;
	esac

	say ""
	say "Start with: infinity-cube init my-space && infinity-cube run my-space"
}

main() {
	case "$#:${1-}" in
	0:) mode=desktop ;;
	1:--cli) mode=cli ;;
	*) fail "usage: install.sh [--cli]" ;;
	esac

	need curl
	need uname
	need mktemp
	target="$(detect_target)"
	repo="${INFINITY_CUBE_REPO:-tobyhede/infinity-cube}"
	download_url="${INFINITY_CUBE_DOWNLOAD_URL:-}"
	preview_label=''
	requested="${INFINITY_CUBE_VERSION:-}"
	if [ "$mode" = desktop ]; then
		[ "$target" = aarch64-apple-darwin ] || offer_cli
		need hdiutil
		need ditto
		need codesign
	else
		need tar
	fi

	work="$(mktemp -d "${TMPDIR:-/tmp}/infinity-cube-install.XXXXXX")"
	staged=""
	desktop_stage=""
	mounted=""
	trap cleanup EXIT
	trap 'exit 1' HUP INT TERM

	if [ -n "$requested" ]; then
		tag="v${requested#v}"
	elif [ -n "$download_url" ]; then
		fail "INFINITY_CUBE_DOWNLOAD_URL needs INFINITY_CUBE_VERSION"
	elif [ "$mode" = desktop ]; then
		# The branch's Atom feed, not api.github.com: the API allows 60 anonymous
		# requests an hour from one address, which CI runners and offices share.
		status="$(request '=https' -D "$work/headers" -o "$work/feed" -w '%{http_code}' \
			"https://github.com/$repo/commits/desktop-preview.atom")" ||
			fail "could not resolve the desktop preview"
		case "$status" in
		200)
			# tr, sed and grep, not an XML parser or jq, so a stock macOS can run
			# it; the test "installs the desktop preview when the main lookup
			# returns 200" in test/unit/install-script.test.ts runs with a jq that
			# fails. The first entry is the branch's newest commit, and its
			# <updated> is the committer date in UTC. GitHub escapes < in titles
			# and messages, so no commit text can pose as either element.
			LC_ALL=C tr -d '\r\n' < "$work/feed" |
				LC_ALL=C sed -e 's|</entry>.*||' -e 's|.*<entry>||' > "$work/entry"
			source="$(grep -o '<id>tag:github.com,2008:Grit::Commit/[^<]*</id>' "$work/entry" | head -n 1 | sed 's|.*/\([^/]*\)</id>$|\1|')"
			case "$source" in *[!0-9a-f]* | '') fail "invalid desktop preview commit" ;; esac
			[ "${#source}" -eq 40 ] || fail "invalid desktop preview commit"
			day="$(grep -o '<updated>[0-9]\{4\}-[0-9][0-9]-[0-9][0-9]T[0-9:]*Z</updated>' "$work/entry" | head -n 1 | sed 's/<updated>\([0-9-]*\)T.*/\1/')"
			[ -n "$day" ] || fail "invalid desktop preview date"
			# publish-main-preview.sh builds the same tag; the test "names the
			# release that the installer looks for" in
			# test/unit/publish-main-preview.test.ts holds them together.
			short="$(printf '%.8s' "$source")"
			preview_label="preview $day ($short)"
			tag="main-preview-$day-$short"
			download_url="https://github.com/$repo/releases/download/$tag"
			probe="$(request '=https' -o "$work/VERSION" -w '%{http_code}' "$download_url/VERSION")" ||
				fail "could not read the version for $tag"
			[ "$probe" = 200 ] || fail "could not read the version for $tag (HTTP $probe)"
			say "Desktop preview from main commit $source"
			say "This build does not check for updates. Rerun this installer to upgrade, or set INFINITY_CUBE_VERSION to install a tagged release with the updater."
			;;
		404)
			# GitHub answers 404 while the desktop-preview branch does not exist.
			tag="$(latest_tag "$repo" "$work")"
			say "No main preview is available yet. Installing tagged release $tag."
			;;
		*) fail "could not resolve the desktop preview ($(refusal "$status" "$work/feed" "$work/headers")); set INFINITY_CUBE_VERSION to install a tagged release" ;;
		esac
	else
		tag="$(latest_tag "$repo" "$work")"
	fi
	version="${tag#v}"
	if [ -f "$work/VERSION" ]; then
		version="$(cat "$work/VERSION")"
		case "$version" in *[!0-9A-Za-z.+-]* | '') fail "invalid desktop preview version" ;; esac
	fi
	[ -n "$download_url" ] || download_url="https://github.com/$repo/releases/download/$tag"

	if [ "$mode" = desktop ]; then
		install_desktop
	else
		install_cli
	fi
}

main "$@"
