#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# The source repository has tags, but Artifex publishes releases separately.
version="${1:-}"
if [[ -z "$version" ]]; then
  version=$(gh api repos/ArtifexSoftware/ghostpdl-downloads/releases/latest \
    --jq '.assets[].name' | sed -nE 's/^ghostpdl-([0-9]+\.[0-9]+\.[0-9]+)\.tar\.gz$/\1/p')
fi
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Expected a stable GhostPDL release version." >&2
  exit 1
fi

current=$(<ghostpdl.version)
if [[ "$current" == "$version" ]]; then
  echo "Already using GhostPDL $version."
  exit 0
fi
if ! git diff --quiet HEAD -- ghostpdl ghostpdl.version package.json package-lock.json; then
  echo "Commit or stash pending GhostPDL or package changes before updating." >&2
  exit 1
fi

git submodule update --init --depth 1 ghostpdl
git -C ghostpdl fetch --no-tags --depth 1 origin "refs/tags/ghostpdl-$version"
package_version=$(node scripts/ghostpdl-version.mjs "$version")
test -n "$package_version"
git -C ghostpdl checkout --detach FETCH_HEAD
printf '%s\n' "$version" > ghostpdl.version
git add ghostpdl ghostpdl.version package.json package-lock.json
echo "Prepared GhostPDL $version for npm $package_version."
