#!/bin/sh
# SPDX-License-Identifier: CECILL-C
#
# Single definition of the belisama quality gates (ADR 0001, section 9).
# Every stage runs in a pinned container. Only `install` and `lock` have network access.
# Every stage that checks or tests the code builds first (ADR 0003, section 10), so that a clean
# run never sees a stale dist.
# `dco` reads the history with the host's git (the slim images have no git).
#
# Usage: scripts/ci-local.sh [dco|lock|install|check|test-bun|test-node|demo|release-pack|all]   (default: all)
# `lock` re-resolves bun.lock after a manifest change, in the same pinned image; it is not part
# of `all`, which always installs from the committed lockfile. `demo` (offline, not part of
# `all`) builds the demo page (demo/) into dist/demo/ for the manual checks. The M0 spikes and their
# `spikes` stage were removed at M1-T12 (D-11); Git history keeps them.
# Set CONTAINER=docker to use docker instead of podman.

set -eu

BUN_IMAGE='docker.io/oven/bun:1.4.5-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643'
NODE_IMAGE='docker.io/library/node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb'
CONTAINER="${CONTAINER:-podman}"
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)

# run <container options> <image> <command...>
run() {
  options=$1
  image=$2
  shift 2
  # shellcheck disable=SC2086 # options are split on purpose; empty options expand to nothing
  "$CONTAINER" run --rm $options -e DO_NOT_TRACK=1 -e NO_COLOR -v "$ROOT:/app:Z" -w /app "$image" "$@"
}

stage() {
  printf '\n==> %s\n' "$1"
}

dco() {
  stage dco
  git -C "$ROOT" log --no-merges --format='%H%x00%B%x1e' HEAD |
    run '-i --network=none' "$BUN_IMAGE" bun scripts/check-dco.ts
}

lock() {
  stage lock
  run '' "$BUN_IMAGE" bun install
}

install() {
  stage install
  # From a clean tree, as a CI does: bun does not prune its store, and the licence check reads it.
  # If the download fails, node_modules stays empty: run `install` again.
  run '' "$BUN_IMAGE" sh -c 'rm -rf node_modules packages/*/node_modules && bun install --frozen-lockfile'
}

check() {
  stage check
  run --network=none "$BUN_IMAGE" bun run check
}

test_bun() {
  stage test-bun
  run --network=none "$BUN_IMAGE" sh -c 'bun scripts/build.ts && bun test'
}

test_node() {
  stage test-node
  run --network=none "$NODE_IMAGE" sh -c 'node scripts/build.ts && node node_modules/vitest/vitest.mjs run --coverage'
}

release_pack() {
  stage release-pack
  # The tarballs the release workflow publishes (ADR 0006, section 1): built, checked in release
  # mode, kept in dist/tarballs. Not part of `all`, which runs before it.
  run --network=none "$BUN_IMAGE" sh -c 'rm -rf dist/tarballs && bun scripts/build.ts && bun scripts/check-pack.ts --release --out dist/tarballs'
}

demo() {
  stage demo
  run --network=none "$BUN_IMAGE" sh -c 'bun scripts/build.ts && bun scripts/build-demo.ts'
}

case "${1:-all}" in
  dco) dco ;;
  lock) lock ;;
  install) install ;;
  check) check ;;
  test-bun) test_bun ;;
  test-node) test_node ;;
  demo) demo ;;
  release-pack) release_pack ;;
  all) dco && install && check && test_bun && test_node ;;
  *)
    echo "unknown stage: $1 (expected dco, lock, install, check, test-bun, test-node, demo, release-pack or all)" >&2
    exit 2
    ;;
esac
