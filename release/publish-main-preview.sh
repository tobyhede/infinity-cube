#!/usr/bin/env bash
set -euo pipefail

# install.sh builds the same tag; the test "names the release that the
# installer looks for" in test/unit/publish-main-preview.test.ts holds them together.
day=$(TZ=UTC git show -s --format=%cd --date=format-local:%Y-%m-%d "$SOURCE")
short=${SOURCE:0:8}
tag="main-preview-$day-$short"
asset="InfinityCube-$VERSION-aarch64-apple-darwin.dmg"
gh_repo="repos/$GITHUB_REPOSITORY"
ref=heads/desktop-preview

# A retry may find a draft with incomplete uploads, or a complete public build.
if ! view=$(gh release view "$tag" --json isDraft,targetCommitish --jq '"\(.isDraft) \(.targetCommitish)"' 2>&1); then
  if [[ $view != 'release not found' ]]; then
    printf 'Could not look up %s: %s\n' "$tag" "$view" >&2
    exit 1
  fi
  gh release create "$tag" --target "$SOURCE" --draft --prerelease --latest=false \
    --title "Desktop preview $day ($short)" \
    --notes "Apple silicon desktop preview from $SOURCE. Build: $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
  draft=true
else
  read -r draft target <<< "$view"
  # Only a release this workflow made for the full SHA is reused. A release
  # made by hand or aimed at a branch may hold another commit's build.
  if [[ $target != "$SOURCE" ]]; then
    printf 'Release %s targets %s, not %s\n' "$tag" "$target" "$SOURCE" >&2
    exit 1
  fi
fi
if [[ $draft == true ]]; then
  printf '%s\n' "$VERSION" > VERSION
  sha256sum "$asset" > SHA256SUMS
  gh release upload "$tag" --clobber "$asset" VERSION SHA256SUMS
  gh release edit "$tag" --draft=false --prerelease --latest=false
fi

url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/releases/download/$tag"
mkdir -p verify
cd verify
for file in VERSION SHA256SUMS "$asset"; do
  curl --fail --location --silent --show-error --retry 4 --retry-all-errors "$url/$file" -o "$file"
done
test "$(cat VERSION)" = "$VERSION"
test "$(sha256sum "$asset")" = "$(cat SHA256SUMS)"

# Omitting force makes the update fast-forward-only (GitHub REST API,
# https://docs.github.com/en/rest/git/refs#update-a-reference). If another job
# creates the branch first, retry. An older preview is already covered.
if ! gh api -X PATCH "$gh_repo/git/refs/$ref" -f sha="$SOURCE" --silent &&
   ! gh api -X POST "$gh_repo/git/refs" -f ref="refs/$ref" -f sha="$SOURCE" --silent &&
   ! gh api -X PATCH "$gh_repo/git/refs/$ref" -f sha="$SOURCE" --silent; then
  relation=$(gh api "$gh_repo/compare/$SOURCE...desktop-preview" --jq .status)
  [[ $relation == ahead || $relation == identical ]]
fi
printf 'Verified %s at %s (%s)\n' "$asset" "$url" "$SOURCE" >> "$GITHUB_STEP_SUMMARY"
