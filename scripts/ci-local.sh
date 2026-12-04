#!/bin/sh
# SPDX-License-Identifier: CECILL-C
#
# Single definition of the belisama quality gates (ADR 0001, section 9).
# Every stage runs in a pinned container. Only `install` and `lock` have network access.
# Every stage that checks or tests the code builds first (ADR 0003, section 10), so that a clean
# run never sees a stale dist.
# `dco` reads the history with the host's git (the slim images have no git).
#
# Usage: scripts/ci-local.sh [dco|lock|install|check|test-bun|test-node|e2e|demo|release-pack|perf|all]   (default: all)
# `lock` re-resolves bun.lock after a manifest change, in the same pinned image; it is not part
# of `all`, which always installs from the committed lockfile. `install` also builds the
# end-to-end image (scripts/e2e.Containerfile, ADR 0007) unless its tag exists; `e2e` builds the
# packages, the end-to-end pages (e2e/pages/) and the demo page (dist/demo/, for the automated
# pre-check of the manual checks in e2e/demo.e2e.ts) offline, then runs the end-to-end tests in
# headless Chromium, offline, as the image's unprivileged user. `demo` (offline, not part of
# `all`) builds the demo page (demo/) into dist/demo/ for the manual checks. `perf` (offline, not
# part of `all`: it measures and never gates, its timings depend on the host) builds the demo and
# the minimal hosts of perf/, then runs the load and interaction baseline (scripts/perf.ts) in the
# end-to-end image; its options follow the stage's name (`perf --runs 3 --pages demo,core`).
# The M0 spikes and their `spikes` stage were removed at M1-T12 (D-11); Git history keeps them.
# Set CONTAINER=docker to use docker instead of podman.

set -eu

BUN_IMAGE='docker.io/oven/bun:1.4.5-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643'
NODE_IMAGE='docker.io/library/node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb'
CONTAINER="${CONTAINER:-podman}"
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
# The end-to-end image is built locally, so it has no digest: its tag is the first 12 hexadecimal
# digits of the sha256 of its Containerfile and of NODE_IMAGE, and it is rebuilt when either
# changes (ADR 0007, section 1). The workflow check accepts this name in this form only.
E2E_TAG=$({ cat "$ROOT/scripts/e2e.Containerfile"; printf '%s' "$NODE_IMAGE"; } | sha256sum | cut -c1-12)
E2E_IMAGE="localhost/belisama-e2e:$E2E_TAG"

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
  if "$CONTAINER" image inspect "$E2E_IMAGE" >/dev/null 2>&1; then
    echo "e2e image $E2E_IMAGE exists"
  else
    # Network: apt downloads Chromium from snapshot.debian.org (with retries, see the Containerfile).
    "$CONTAINER" build --build-arg NODE_IMAGE="$NODE_IMAGE" -t "$E2E_IMAGE" \
      -f "$ROOT/scripts/e2e.Containerfile" "$ROOT/scripts"
  fi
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

e2e() {
  stage e2e
  if ! "$CONTAINER" image inspect "$E2E_IMAGE" >/dev/null 2>&1; then
    echo "e2e: no image $E2E_IMAGE: run scripts/ci-local.sh install first" >&2
    return 1
  fi
  run --network=none "$BUN_IMAGE" sh -c 'bun scripts/build.ts && bun scripts/build-e2e.ts && bun scripts/build-demo.ts'
  # The image's user `node` (not root) runs the browser; the tree is mounted read-only, so the
  # browser profile and Vite's cache live in the container's /tmp, and Vitest loads its
  # configuration with Vite's runner (the default loader writes a bundle into node_modules).
  "$CONTAINER" run --rm --network=none -e DO_NOT_TRACK=1 -e NO_COLOR \
    -v "$ROOT:/app:ro,Z" -w /app "$E2E_IMAGE" \
    node node_modules/vitest/vitest.mjs run --config vitest.e2e.config.ts --configLoader runner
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

perf() {
  stage perf
  if ! "$CONTAINER" image inspect "$E2E_IMAGE" >/dev/null 2>&1; then
    echo "perf: no image $E2E_IMAGE: run scripts/ci-local.sh install first" >&2
    return 1
  fi
  run --network=none "$BUN_IMAGE" sh -c 'bun scripts/build.ts && bun scripts/build-demo.ts && bun scripts/build-perf.ts'
  # As `e2e`: the image's user `node`, the tree read-only; the server listens on the loopback only.
  "$CONTAINER" run --rm --network=none -e DO_NOT_TRACK=1 -e NO_COLOR \
    -v "$ROOT:/app:ro,Z" -w /app "$E2E_IMAGE" node scripts/perf.ts "$@"
}

case "${1:-all}" in
  dco) dco ;;
  lock) lock ;;
  install) install ;;
  check) check ;;
  test-bun) test_bun ;;
  test-node) test_node ;;
  e2e) e2e ;;
  demo) demo ;;
  release-pack) release_pack ;;
  perf) shift && perf "$@" ;;
  all) dco && install && check && test_bun && test_node && e2e ;;
  *)
    echo "unknown stage: $1 (expected dco, lock, install, check, test-bun, test-node, e2e, demo, release-pack, perf or all)" >&2
    exit 2
    ;;
esac
