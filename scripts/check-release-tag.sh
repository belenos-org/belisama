#!/bin/sh
# SPDX-License-Identifier: CECILL-C
#
# Release check (ADR 0006, section 7): the commit being packed must carry the tag v<version> of
# the version it releases. The release workflow packs the head of main; without this check, commits
# made after the release commit would be published under its version. Run first by the `pack` job
# of release.yml (scripts/lib/workflow.ts requires it). Reads the version of @belisama/core, which
# the Changesets `fixed` group shares with every released package.
set -eu
cd "$(dirname -- "$0")/.."
version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' packages/core/package.json)
tag="v$version"
head=$(git rev-parse HEAD)
tagged=$(git rev-parse -q --verify "refs/tags/$tag^{commit}" || true)
if [ -z "$tagged" ]; then
  echo "release: no tag $tag; tag the release commit before dispatching the release" >&2
  exit 1
fi
if [ "$tagged" != "$head" ]; then
  echo "release: $tag is $tagged but HEAD is $head; dispatch from the tagged release commit" >&2
  exit 1
fi
echo "release: HEAD carries $tag"
