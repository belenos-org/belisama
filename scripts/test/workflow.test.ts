// SPDX-License-Identifier: CECILL-C
// The CI definition pins what it runs, never publishes and checks the DCO (ADR 0001, section 9).
import { describe, expect, it } from 'vitest'
import {
  checkContainerfile,
  checkImagePins,
  checkOfflineStages,
  checkWorkflow,
  publishCommandsIn,
} from '../lib/workflow.ts'

const SHA = '3d3c42e5aac5ba805825da76410c181273ba90b1'
const DIGEST = `sha256:${'b'.repeat(64)}`
const workflow = `
on:
  push:
    branches: [main]
  pull_request:
jobs:
  dco:
    steps:
      - uses: actions/checkout@${SHA} # v7.0.1
      - run: scripts/ci-local.sh dco
`

describe('checkWorkflow', () => {
  it('accepts a pinned workflow with a DCO job on push and pull request', () => {
    expect(checkWorkflow(workflow)).toEqual([])
  })

  it('refuses an action that is not pinned by commit SHA', () => {
    expect(checkWorkflow(workflow.replace(`@${SHA}`, '@v7'))).toEqual([
      'action "actions/checkout@v7" is not pinned by a 40-character commit SHA',
    ])
  })

  it('refuses every publish command', () => {
    for (const command of [
      'npm publish',
      'bun publish --access public',
      'bunx changeset publish',
      'npx npm@11 publish',
      'npm -w packages/core publish',
      'pnpm -r publish',
      'lerna publish',
      'npx semantic-release',
      'npx release-it',
    ]) {
      expect(checkWorkflow(`${workflow}      - run: ${command}\n`), command).toEqual([
        `publish command found: "${command}"`,
      ])
    }
  })

  it('refuses a publish token and a private Tiptap registry', () => {
    for (const [line, found] of [
      // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression syntax
      ['      env:\n        NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}', 'NODE_AUTH_TOKEN'],
      ['      - run: echo "$TIPTAP_PRO_TOKEN"', 'TIPTAP_PRO_TOKEN'],
      ['      - run: bun config set registry https://registry.tiptap.dev/', 'registry.tiptap.dev'],
    ]) {
      expect(checkWorkflow(`${workflow}${line}\n`), line).toContain(
        `publish token or Tiptap registry found: "${found}"`,
      )
    }
  })

  it('refuses a workflow that does not run on both push and pull_request', () => {
    expect(checkWorkflow(workflow.replace('  pull_request:\n', ''))).toEqual([
      'workflow must run on push and pull_request',
    ])
  })

  it('refuses a workflow without the DCO job', () => {
    expect(checkWorkflow(workflow.replace('scripts/ci-local.sh dco', 'echo'))).toEqual([
      'workflow must run "scripts/ci-local.sh dco"',
    ])
  })
})

describe('checkImagePins', () => {
  it('accepts an image pinned by tag and digest', () => {
    expect(checkImagePins(`IMAGE='docker.io/oven/bun:1.4.5-slim@${DIGEST}'`)).toEqual([])
  })

  it('refuses an unpinned image in a variable, a container, an image key or a docker action', () => {
    expect(checkImagePins("BUN_IMAGE='oven/bun:latest'")).toEqual([
      'image "oven/bun:latest" is not pinned by digest',
      'image "oven/bun:latest" is not qualified with a registry',
    ])
    expect(checkImagePins('    container: node:22')).toEqual([
      'image "node:22" is not pinned by digest',
      'image "node:22" is not qualified with a registry',
    ])
    expect(checkImagePins('      image: postgres:17')).toEqual([
      'image "postgres:17" is not pinned by digest',
      'image "postgres:17" is not qualified with a registry',
    ])
    expect(checkWorkflow(`${workflow}      - uses: docker://alpine:3\n`)).toEqual([
      'image "alpine:3" is not pinned by digest',
      'image "alpine:3" is not qualified with a registry',
    ])
  })

  it('accepts a pinned image in a container block', () => {
    expect(
      checkImagePins(`    container:\n      image: docker.io/library/node:22@${DIGEST}\n`),
    ).toEqual([])
  })

  it('accepts a docker action pinned by digest', () => {
    expect(
      checkWorkflow(`${workflow}      - uses: docker://docker.io/library/alpine:3@${DIGEST}\n`),
    ).toEqual([])
  })

  it('refuses a pinned image without its registry, which short-name resolution would choose', () => {
    expect(checkImagePins(`    container:\n      image: node:22@${DIGEST}\n`)).toEqual([
      `image "node:22@${DIGEST}" is not qualified with a registry`,
    ])
    expect(checkWorkflow(`${workflow}      - uses: docker://alpine:3@${DIGEST}\n`)).toEqual([
      `image "alpine:3@${DIGEST}" is not qualified with a registry`,
    ])
  })

  it('reads the image of every container run or create, wherever it is named', () => {
    const cases: [string, string[]][] = [
      [
        '  "$CONTAINER" run --rm --network=none alpine:latest true',
        [
          'image "alpine:latest" is not pinned by digest',
          'image "alpine:latest" is not qualified with a registry',
        ],
      ],
      [
        '  podman run --rm -v "$ROOT:/app:Z" -w /app --network=none quay.io/x/y:latest true',
        ['image "quay.io/x/y:latest" is not pinned by digest'],
      ],
      [
        '  run --network=none quay.io/x/y:latest true',
        ['image "quay.io/x/y:latest" is not pinned by digest'],
      ],
      [
        `  run '-i --network=none' "alpine@${DIGEST}" true`,
        [`image "alpine@${DIGEST}" is not qualified with a registry`],
      ],
      [
        '  docker create --network=none --name x alp"ine:la"test',
        [
          'image "alpine:latest" is not pinned by digest',
          'image "alpine:latest" is not qualified with a registry',
        ],
      ],
      ['  X_IMAGE=quay.io/x/y:latest', ['image "quay.io/x/y:latest" is not pinned by digest']],
      ['  "$CONTAINER" run --rm --network=none "$NODE_IMAGE" node -v', []],
      // The helper's own parameters: its callers' images are read where they call it.
      ['  "$CONTAINER" run --rm $options -w /app "$image" "$@"', []],
      [
        '  "$CONTAINER" run --network=none $opts alpine:latest',
        [
          'image "alpine:latest" is not pinned by digest',
          'image "alpine:latest" is not qualified with a registry',
        ],
      ],
      [`  "$CONTAINER" run --network=none "docker.io/library/node:22@${DIGEST}" node`, []],
      [`  run --network=none 'ghcr.io/x/y@${DIGEST}' true`, []],
    ]
    for (const [line, problems] of cases) expect(checkImagePins(line), line).toEqual(problems)
  })

  it('refuses an image without a digest', () => {
    expect(checkImagePins("IMAGE='docker.io/oven/bun:1.4.5-slim'")).toEqual([
      'image "docker.io/oven/bun:1.4.5-slim" is not pinned by digest',
    ])
  })
})

// biome-ignore-start lint/suspicious/noTemplateCurlyInString: shell and Containerfile syntax
// The end-to-end image is built locally, so it has no digest (ADR 0007, section 1): its tag is
// computed by ci-local.sh from the Containerfile and NODE_IMAGE, in exactly this form.
const E2E_TAG_LINE =
  'E2E_TAG=$({ cat "$ROOT/scripts/e2e.Containerfile"; printf \'%s\' "$NODE_IMAGE"; } | sha256sum | cut -c1-12)'
const E2E_IMAGE_LINE = 'E2E_IMAGE="localhost/belisama-e2e:$E2E_TAG"'

describe('checkImagePins, the end-to-end image (ADR 0007, section 1)', () => {
  it('accepts the local image whose tag the script computes', () => {
    expect(checkImagePins(`${E2E_TAG_LINE}\n${E2E_IMAGE_LINE}\n`)).toEqual([])
  })

  it('refuses the local image when the tag is not computed, or computed otherwise', () => {
    expect(checkImagePins(`${E2E_IMAGE_LINE}\n`)).toEqual([
      'image "localhost/belisama-e2e:$E2E_TAG" is not pinned by digest',
    ])
    expect(checkImagePins(`E2E_TAG=0123456789ab\n${E2E_IMAGE_LINE}\n`)).toEqual([
      `E2E_TAG must be assigned once, only as: ${E2E_TAG_LINE}`,
      'image "localhost/belisama-e2e:$E2E_TAG" is not pinned by digest',
    ])
    expect(checkImagePins(`${E2E_TAG_LINE}\nE2E_TAG=latest\n${E2E_IMAGE_LINE}\n`)).toEqual([
      `E2E_TAG must be assigned once, only as: ${E2E_TAG_LINE}`,
      'image "localhost/belisama-e2e:$E2E_TAG" is not pinned by digest',
    ])
    const sha1 = E2E_TAG_LINE.replace('sha256sum', 'sha1sum')
    expect(checkImagePins(`${sha1}\n${E2E_IMAGE_LINE}\n`)).toEqual([
      `E2E_TAG must be assigned once, only as: ${E2E_TAG_LINE}`,
      'image "localhost/belisama-e2e:$E2E_TAG" is not pinned by digest',
    ])
  })

  it('refuses any other local name or tag, a literal tag included', () => {
    for (const image of [
      'localhost/belisama-e2e:0123456789ab',
      'localhost/belisama-e2e:latest',
      'localhost/belisama-e2e:${E2E_TAG}',
      'localhost/other:$E2E_TAG',
    ]) {
      expect(checkImagePins(`${E2E_TAG_LINE}\n  "$CONTAINER" run --rm ${image} true\n`)).toEqual([
        `image "${image}" is not pinned by digest`,
      ])
    }
  })

  it('counts every binding of E2E_TAG as an assignment, however it is spelt', () => {
    const problems = [
      `E2E_TAG must be assigned once, only as: ${E2E_TAG_LINE}`,
      'image "localhost/belisama-e2e:$E2E_TAG" is not pinned by digest',
    ]
    for (const binding of [
      'for E2E_TAG in latest; do :; done',
      'read -r E2E_TAG < /tmp/tag',
      'IFS=: read -r OTHER E2E_TAG',
      'export E2E_TAG=latest',
      'local E2E_TAG=latest',
      'readonly E2E_TAG=latest',
      'declare -r E2E_TAG=latest',
      'typeset E2E_TAG',
      'E2E_TAG+=x',
      ': "${E2E_TAG:=latest}"',
      ': ${E2E_TAG=latest}',
      'printf -v E2E_TAG latest',
      'unset E2E_TAG',
      'eval "E2E_TAG=latest"',
      'E2E_""TAG=latest',
      'E2E_\\TAG=latest',
      "'E2E_TAG'=latest",
      'true; E2E_TAG=latest',
      'env E2E_TAG=latest sh',
    ]) {
      expect(checkImagePins(`${E2E_TAG_LINE}\n${binding}\n${E2E_IMAGE_LINE}\n`), binding).toEqual(
        problems,
      )
    }
  })

  it('reads E2E_TAG without binding it, and ignores comments', () => {
    for (const line of ['echo "$E2E_TAG"', '# E2E_TAG=latest', 'printf %s "${E2E_TAG}"']) {
      expect(checkImagePins(`${E2E_TAG_LINE}\n${line}\n${E2E_IMAGE_LINE}\n`), line).toEqual([])
    }
  })

  it('reads the whole shell word of an image, quotes removed', () => {
    expect(
      checkImagePins(`${E2E_TAG_LINE}\nE2E_IMAGE="localhost/belisama-e2e:$E2E_TAG"-x\n`),
    ).toEqual(['image "localhost/belisama-e2e:$E2E_TAG-x" is not pinned by digest'])
  })

  it('reads image variables whose name holds a digit', () => {
    expect(checkImagePins("E2E_IMAGE='alpine:3'")).toEqual([
      'image "alpine:3" is not pinned by digest',
      'image "alpine:3" is not qualified with a registry',
    ])
  })

  it('accepts a reference to another image variable, and nothing else', () => {
    expect(
      checkImagePins('  "$CONTAINER" build --build-arg NODE_IMAGE="$NODE_IMAGE" -t "$E2E_IMAGE"'),
    ).toEqual([])
    expect(checkImagePins('X_IMAGE="$HOME"')).toEqual(['image "$HOME" is not pinned by digest'])
  })
})

const STAGES = `#!/bin/sh
CONTAINER="\${CONTAINER:-podman}"
run() {
  options=$1
  image=$2
  shift 2
  "$CONTAINER" run --rm $options -e DO_NOT_TRACK=1 -v "$ROOT:/app:Z" -w /app "$image" "$@"
}
lock() {
  run '' "$BUN_IMAGE" bun install
}
install() {
  run '' "$BUN_IMAGE" sh -c 'rm -rf node_modules && bun install --frozen-lockfile'
  if "$CONTAINER" image inspect "$E2E_IMAGE" >/dev/null 2>&1; then
    echo exists
  else
    "$CONTAINER" build --build-arg NODE_IMAGE="$NODE_IMAGE" -t "$E2E_IMAGE" -f x .
  fi
}
check() {
  run --network=none "$BUN_IMAGE" bun run check
}
dco() {
  git log | run '-i --network=none' "$BUN_IMAGE" bun scripts/check-dco.ts
}
e2e() {
  if ! "$CONTAINER" image inspect "$E2E_IMAGE" >/dev/null 2>&1; then return 1; fi
  "$CONTAINER" run --rm --network=none -e DO_NOT_TRACK=1 \\
    -v "$ROOT:/app:ro,Z" -w /app "$E2E_IMAGE" node x
}
case "\${1:-all}" in
  all) dco && install && check && e2e ;;
esac
`

describe('checkOfflineStages (AGENTS.md, ADR 0001 section 9: only install and lock have network)', () => {
  it('accepts stages whose every container runs with --network=none, install and lock apart', () => {
    expect(checkOfflineStages(STAGES)).toEqual([])
  })

  it('refuses a container run without --network=none in any other stage', () => {
    expect(
      checkOfflineStages(
        STAGES.replace('run --network=none "$BUN_IMAGE" bun run check', `run '' "$BUN_IMAGE" bun`),
      ),
    ).toEqual([`check: "run '' $BUN_IMAGE bun" runs a container without --network=none`])
    expect(checkOfflineStages(STAGES.replace("'-i --network=none'", "'-i'"))).toEqual([
      'dco: "run -i $BUN_IMAGE bun scripts/check-dco.ts" runs a container without --network=none',
    ])
    expect(checkOfflineStages(STAGES.replace('--rm --network=none -e', '--rm -e'))).toEqual([
      'e2e: "$CONTAINER run --rm -e DO_NOT_TRACK=1 -v $ROOT:/app:ro,Z -w /app $E2E_IMAGE node x" runs a container without --network=none',
    ])
    expect(
      checkOfflineStages(`${STAGES}docker run --rm docker.io/x/y@sha256:${'b'.repeat(64)} true\n`),
    ).toEqual([
      `top level: "docker run --rm docker.io/x/y@sha256:${'b'.repeat(64)} true" runs a container without --network=none`,
    ])
  })

  it('refuses any network option other than --network=none, install included', () => {
    expect(
      checkOfflineStages(
        STAGES.replace(
          'run \'\' "$BUN_IMAGE" bun install\n',
          'run \'--network=host\' "$BUN_IMAGE" bun install\n',
        ),
      ),
    ).toEqual(['lock: only --network=none is allowed, not "--network=host"'])
    expect(
      checkOfflineStages(
        STAGES.replace('--rm --network=none -e', '--rm --network=none --net host -e'),
      ),
    ).toEqual(['e2e: only --network=none is allowed, not "--net"'])
  })

  it('refuses building, pulling or any other container command outside install and lock', () => {
    expect(
      checkOfflineStages(
        STAGES.replace(
          '  run --network=none "$BUN_IMAGE" bun run check\n',
          '  run --network=none "$BUN_IMAGE" bun run check\n  podman pull docker.io/x/y\n',
        ),
      ),
    ).toEqual(['check: "podman pull docker.io/x/y" is allowed in install and lock only'])
  })

  it('refuses a stage that calls install or lock, and another name for the container command', () => {
    expect(
      checkOfflineStages(
        STAGES.replace('  run --network=none "$BUN_IMAGE" bun run check\n', '  install\n'),
      ),
    ).toEqual(['check: calls install, which has network'])
    expect(checkOfflineStages(`${STAGES}C="$CONTAINER"\n`)).toEqual([
      'top level: the container command may only be named CONTAINER: "C=$CONTAINER"',
    ])
  })
})

const CONTAINERFILE = `# SPDX-License-Identifier: CECILL-C
ARG NODE_IMAGE
FROM \${NODE_IMAGE}
RUN printf '%s\\n' \\
      'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/20261201T000000Z bookworm main' \\
      'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian-security/20261201T000000Z bookworm-security main' \\
      > /etc/apt/sources.list \\
 && rm -f /etc/apt/sources.list.d/* \\
 && apt-get update \\
 && apt-get install -y --no-install-recommends chromium fonts-dejavu-core
USER node
`

describe('checkContainerfile (ADR 0007, section 1)', () => {
  it('accepts an image built FROM the NODE_IMAGE argument with snapshot sources', () => {
    expect(checkContainerfile(CONTAINERFILE)).toEqual([])
  })

  it('refuses any FROM other than one FROM ${NODE_IMAGE}', () => {
    const only = 'the Containerfile must have exactly one FROM, "FROM ${NODE_IMAGE}"'
    for (const from of [
      'FROM docker.io/library/node:22',
      `FROM docker.io/library/node:22@${DIGEST}`,
      'FROM $NODE_IMAGE',
      'FROM ${NODE_IMAGE} AS e2e',
      'from ${NODE_IMAGE}',
      'FROM --platform=linux/amd64 ${NODE_IMAGE}',
    ]) {
      expect(checkContainerfile(CONTAINERFILE.replace('FROM ${NODE_IMAGE}', from))).toContain(only)
    }
    expect(
      checkContainerfile(CONTAINERFILE.replace('USER node', 'FROM ${NODE_IMAGE}\nUSER node')),
    ).toEqual([only])
  })

  it('refuses a default for NODE_IMAGE, or no ARG before FROM', () => {
    const arg = 'the Containerfile must declare "ARG NODE_IMAGE", without a default, before FROM'
    expect(
      checkContainerfile(
        CONTAINERFILE.replace('ARG NODE_IMAGE', `ARG NODE_IMAGE=node:22@${DIGEST}`),
      ),
    ).toEqual([arg])
    expect(checkContainerfile(CONTAINERFILE.replace('ARG NODE_IMAGE\n', ''))).toEqual([arg])
  })

  it('refuses sources outside snapshot.debian.org, two timestamps, contrib and non-free', () => {
    expect(
      checkContainerfile(
        CONTAINERFILE.replace(
          'http://snapshot.debian.org/archive/debian/20261201T000000Z',
          'http://deb.debian.org/debian',
        ),
      ),
    ).toEqual([
      'apt source "http://deb.debian.org/debian" is not snapshot.debian.org at a timestamp',
    ])
    expect(
      checkContainerfile(
        CONTAINERFILE.replace('debian/20261201T000000Z', 'debian/20261101T000000Z'),
      ),
    ).toEqual([
      'the snapshot sources must share one timestamp, not 20261101T000000Z, 20261201T000000Z',
    ])
    expect(
      checkContainerfile(CONTAINERFILE.replace('bookworm main', 'bookworm main contrib')),
    ).toEqual(['only Debian main is allowed, not contrib'])
    expect(
      checkContainerfile(
        CONTAINERFILE.replace('bookworm-security main', 'bookworm-security non-free'),
      ),
    ).toEqual(['only Debian main is allowed, not non-free'])
  })

  it('reads every deb and deb-src line, and wants each on snapshot.debian.org at the timestamp', () => {
    const line =
      'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/20261201T000000Z bookworm main'
    const add = (source: string) =>
      checkContainerfile(CONTAINERFILE.replace(`'${line}'`, `'${line}' '${source}'`))
    expect(
      add('deb-src http://snapshot.debian.org/archive/debian/20261201T000000Z bookworm main'),
    ).toEqual([])
    for (const [source, uri] of [
      ['deb ftp://ftp.debian.org/debian bookworm main', 'ftp://ftp.debian.org/debian'],
      ['deb file:/srv/mirror bookworm main', 'file:/srv/mirror'],
      ['deb mirror+http://example.org/list bookworm main', 'mirror+http://example.org/list'],
      ['deb tor+http://example.onion/debian bookworm main', 'tor+http://example.onion/debian'],
      ['deb-src cdrom:[Debian]/ bookworm main', 'cdrom:[Debian]/'],
      [
        'deb http://snapshot.debian.org/archive/ubuntu/20261201T000000Z noble main',
        'http://snapshot.debian.org/archive/ubuntu/20261201T000000Z',
      ],
    ]) {
      expect(add(source as string), source).toContain(
        `apt source "${uri}" is not snapshot.debian.org at a timestamp`,
      )
    }
  })

  it('reads deb822 sources too', () => {
    const deb822 = (uris: string, components = 'main') =>
      CONTAINERFILE.replace(
        ' && rm -f /etc/apt/sources.list.d/* \\\n',
        ` && rm -f /etc/apt/sources.list.d/* \\\n && printf '%s\\\\n' 'Types: deb' 'URIs: ${uris}' 'Suites: bookworm' 'Components: ${components}' > /etc/apt/sources.list.d/x.sources \\\n`,
      )
    expect(
      checkContainerfile(deb822('http://snapshot.debian.org/archive/debian/20261201T000000Z')),
    ).toEqual([])
    expect(checkContainerfile(deb822('http://deb.debian.org/debian'))).toEqual([
      'apt source "http://deb.debian.org/debian" is not snapshot.debian.org at a timestamp',
    ])
    expect(
      checkContainerfile(
        deb822('http://snapshot.debian.org/archive/debian/20261201T000000Z', 'main contrib'),
      ),
    ).toEqual(['only Debian main is allowed, not contrib'])
  })

  it('refuses any other address, whatever its scheme', () => {
    expect(
      checkContainerfile(
        CONTAINERFILE.replace('USER node', 'RUN curl ftp://example.org/x\nUSER node'),
      ),
    ).toEqual(['address "ftp://example.org/x" is not snapshot.debian.org at a timestamp'])
  })

  it('requires the base image sources to be removed before apt-get update', () => {
    expect(
      checkContainerfile(CONTAINERFILE.replace(' && rm -f /etc/apt/sources.list.d/* \\\n', '')),
    ).toEqual(['the Containerfile must remove /etc/apt/sources.list.d/* before apt-get update'])
  })

  it('refuses unauthenticated apt sources and options', () => {
    expect(
      checkContainerfile(
        CONTAINERFILE.replace('check-valid-until=no]', 'check-valid-until=no trusted=yes]'),
      ),
    ).toEqual(['apt must check signatures: "trusted=yes" is refused'])
    expect(
      checkContainerfile(
        CONTAINERFILE.replace('apt-get install -y', 'apt-get install --allow-unauthenticated -y'),
      ),
    ).toEqual(['apt must check signatures: "--allow-unauthenticated" is refused'])
  })

  it('requires the image to run as the unprivileged node user', () => {
    expect(checkContainerfile(CONTAINERFILE.replace('USER node\n', ''))).toEqual([
      'the Containerfile must end with "USER node"',
    ])
  })
})
// biome-ignore-end lint/suspicious/noTemplateCurlyInString: shell and Containerfile syntax

// biome-ignore-start lint/suspicious/noTemplateCurlyInString: GitHub Actions expression syntax
const release = `name: release
on:
  workflow_dispatch:
    inputs:
      publish:
        type: boolean
        default: false
permissions: {}
jobs:
  pack:
    if: github.ref == 'refs/heads/main'
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@${SHA} # v7.0.1
        with:
          persist-credentials: false
      - run: scripts/check-release-tag.sh
      - run: scripts/ci-local.sh all
  publish:
    needs: pack
    if: inputs.publish && github.ref == 'refs/heads/main'
    environment: npm
    permissions:
      id-token: write
    container:
      image: docker.io/library/node:24@${DIGEST}
    steps:
      - env:
          RUNNER_ENVIRONMENT: \${{ runner.environment }}
        run: |
          npm publish ./tarballs/belisama-core-$VERSION.tgz --access public --provenance
`
// biome-ignore-end lint/suspicious/noTemplateCurlyInString: GitHub Actions expression syntax

describe('checkWorkflow on release.yml (ADR 0006, section 5)', () => {
  const check = (text: string) => checkWorkflow(text, 'release.yml')

  // A dispatch packs the head of main: without this step, commits made after the release commit
  // would be published under its version (found on 2026-12-02, before the first publication).
  it('requires the pack job to check that the commit carries the tag of its version, first', () => {
    const missing = 'job pack must run scripts/check-release-tag.sh before any other run step'
    expect(check(release.replace('      - run: scripts/check-release-tag.sh\n', ''))).toEqual([
      missing,
    ])
    expect(
      check(
        release.replace(
          '      - run: scripts/check-release-tag.sh\n      - run: scripts/ci-local.sh all\n',
          '      - run: scripts/ci-local.sh all\n      - run: scripts/check-release-tag.sh\n',
        ),
      ),
    ).toEqual([missing])
  })

  it('accepts a dispatch-only workflow whose guarded publish job alone may publish', () => {
    expect(check(release)).toEqual([])
  })

  it('refuses another trigger, and a missing or false-by-default publish input', () => {
    expect(
      check(release.replace('  workflow_dispatch:\n', '  push:\n  workflow_dispatch:\n')),
    ).toEqual(['release.yml must run on workflow_dispatch only'])
    expect(check(release.replace('        default: false\n', '        default: true\n'))).toEqual([
      'release.yml needs a boolean input "publish" that defaults to false',
    ])
  })

  it('refuses top-level permissions other than {}', () => {
    expect(check(release.replace('permissions: {}\n', 'permissions: write-all\n'))).toEqual([
      'release.yml must set top-level permissions to {}',
      'top level: write-all is refused',
    ])
  })

  it('refuses a publish job without its guard, its environment or with more permissions', () => {
    expect(
      check(release.replace("if: inputs.publish && github.ref == 'refs/heads/main'", 'if: true')),
    ).toEqual(["job publish must run only if inputs.publish && github.ref == 'refs/heads/main'"])
    expect(check(release.replace('    environment: npm\n', ''))).toEqual([
      'job publish must use the environment npm',
    ])
    expect(
      check(
        release.replace(
          '      id-token: write\n',
          '      id-token: write\n      contents: write\n',
        ),
      ),
    ).toEqual(['job publish may only have the permission id-token: write'])
  })

  it('keeps the OIDC permission, the environment and publishing out of other jobs', () => {
    const leaky = release.replace(
      '      - run: scripts/ci-local.sh all\n',
      '    environment: npm\n      - run: npm publish ./x.tgz\n      id-token: write\n',
    )
    expect(check(leaky)).toEqual([
      'job pack: an environment is only for the publish job',
      'job pack: publish command found: "npm publish ./x.tgz"',
      'job pack: id-token: write is only for the publish job',
    ])
  })

  // Trusted publishing is on since 0.2.0 (2026-12-06): the publish job authenticates by OIDC
  // alone, so an npm token has no use anywhere, the publish job included (ADR 0006, section 6).
  it('refuses an npm token everywhere, the publish job included, in any case', () => {
    const token = (line: string) => `publish token or Tiptap registry found: "${line}"`
    expect(
      check(
        release.replace(
          '        run: |\n',
          '          NPM_TOKEN: $' + '{{ secrets.NPM_TOKEN }}\n        run: |\n',
        ),
      ),
    ).toEqual([token('NPM_TOKEN'), 'release.yml needs no secret: "secrets.NPM_TOKEN"'])
    expect(
      check(release.replace('permissions: {}\n', 'permissions: {}\nenv:\n  npm_token: x\n')),
    ).toEqual([token('npm_token')])
    expect(
      check(
        release.replace('      - run: scripts/ci-local.sh all\n', '      - run: echo $NPM_TOKEN\n'),
      ),
    ).toEqual([token('NPM_TOKEN')])
  })

  // A token under another name, or written for npm by hand, is still a token.
  it('refuses a token whatever its name, and any npm authentication written by hand', () => {
    const token = (found: string) => `publish token or Tiptap registry found: "${found}"`
    for (const [line, found] of [
      ['          MY_NPM_TOKEN: x', 'NPM_TOKEN'],
      ['          NPM_TOKEN_2: x', 'NPM_TOKEN'],
      ["          echo '//registry.npmjs.org/:_authToken=x' > .npmrc", '_authToken'],
      ['          export NPM_CONFIG_USERCONFIG=/tmp/npmrc', 'NPM_CONFIG_USERCONFIG'],
      ['          export NPM_CONFIG__AUTH=x', 'NPM_CONFIG__AUTH'],
    ] as const) {
      expect(check(`${release}${line}\n`), line).toEqual([token(found)])
    }
  })

  // The publish job needs no secret at all: OIDC gives it its identity.
  it('refuses any secret in release.yml', () => {
    expect(
      check(
        release.replace(
          '      - run: scripts/ci-local.sh all\n',
          '      - run: echo $' + '{{ secrets.PUBLISH }}\n',
        ),
      ),
    ).toEqual(['release.yml needs no secret: "secrets.PUBLISH"'])
  })

  it('reads quoted and commented job keys as jobs, and refuses what they hide', () => {
    const sneaky =
      `${release}  "sneaky": # x
    runs-on: ubuntu-24.04
    environment: { name: npm }
    permissions: write-all
    steps:
      - run: echo $` +
      `{{ secrets.npm_token }}
`
    expect(check(sneaky)).toEqual([
      "job sneaky must run only if github.ref == 'refs/heads/main'",
      'job sneaky: an environment is only for the publish job',
      'job sneaky: write-all is refused',
      'publish token or Tiptap registry found: "npm_token"',
      'release.yml needs no secret: "secrets.npm_token"',
    ])
    expect(check(`${release}  odd: { runs-on: x }\n`)).toEqual([
      'release.yml: cannot read the job line "  odd: { runs-on: x }"',
    ])
  })

  it('refuses a quoted extra trigger', () => {
    expect(
      check(release.replace('  workflow_dispatch:\n', '  "push":\n  workflow_dispatch:\n')),
    ).toEqual(['release.yml must run on workflow_dispatch only'])
  })

  it('requires the guard and the dependency on pack at the level of the publish job', () => {
    const stepGuard = release
      .replace("    if: inputs.publish && github.ref == 'refs/heads/main'\n", '')
      .replace(
        '      - env:\n',
        "      - if: inputs.publish && github.ref == 'refs/heads/main'\n        env:\n",
      )
    expect(check(stepGuard)).toEqual([
      "job publish must run only if inputs.publish && github.ref == 'refs/heads/main'",
    ])
    expect(check(release.replace('    needs: pack\n', ''))).toEqual(['job publish must need pack'])
    expect(check(release.replace("    if: github.ref == 'refs/heads/main'\n", ''))).toEqual([
      "job pack must run only if github.ref == 'refs/heads/main'",
    ])
  })

  it('accepts only "npm publish ./<file>.tgz" with flags as a publish command', () => {
    for (const command of [
      'npm publish',
      'npm publish packages/core',
      'bun publish ./a.tgz',
      'npm publish ./a.tgz && curl https://example.com',
      'npm stage publish ./a.tgz',
    ]) {
      expect(
        check(
          release.replace(
            'npm publish ./tarballs/belisama-core-$VERSION.tgz --access public --provenance',
            command,
          ),
        ),
        command,
      ).toEqual([
        `job publish: publish command must be "npm publish ./<file>.tgz [--flag ...]", not "${command}"`,
      ])
    }
  })

  it('refuses caches and checkouts that keep credentials', () => {
    expect(
      check(
        release.replace('          persist-credentials: false\n', '          fetch-depth: 0\n'),
      ),
    ).toEqual(['release.yml: every actions/checkout needs persist-credentials: false'])
    expect(
      check(
        release.replace(
          '      - run: scripts/ci-local.sh all\n',
          `      - uses: actions/cache@${SHA}\n`,
        ),
      ),
    ).toEqual(['release.yml must not use a cache'])
  })

  it('still refuses NODE_AUTH_TOKEN and unpinned actions and images', () => {
    expect(check(`${release}          NODE_AUTH_TOKEN: x\n`)).toEqual([
      'publish token or Tiptap registry found: "NODE_AUTH_TOKEN"',
    ])
    expect(check(release.replace(`@${DIGEST}`, ''))).toEqual([
      'image "docker.io/library/node:24" is not pinned by digest',
    ])
  })
})

describe('checkWorkflow on any other workflow', () => {
  it('refuses the OIDC permission and the release environment', () => {
    expect(
      checkWorkflow(`${workflow}    permissions:\n      id-token: write\n    environment: npm\n`),
    ).toEqual([
      'id-token: write is only for the publish job of release.yml',
      'an environment is only for the publish job of release.yml',
    ])
  })
})

describe('publishCommandsIn', () => {
  it('finds publish tokens in scripts and in package.json scripts', () => {
    expect(
      publishCommandsIn('scripts/release.sh', '#!/bin/sh\nexport NPM_CONFIG_USERCONFIG=/tmp/x\n'),
    ).toEqual([
      'scripts/release.sh: publish token or Tiptap registry found: "NPM_CONFIG_USERCONFIG"',
    ])
    expect(
      publishCommandsIn(
        'package.json',
        JSON.stringify({
          scripts: { login: 'npm config set //registry.npmjs.org/:_authToken=$T' },
        }),
      ),
    ).toEqual([
      'package.json: publish token or Tiptap registry found in scripts.login: "_authToken"',
    ])
  })

  it('finds publish commands in scripts and in package.json scripts', () => {
    expect(
      publishCommandsIn(
        'scripts/release.sh',
        '#!/bin/sh\nbun run build\nnpm publish --access public\n',
      ),
    ).toEqual(['scripts/release.sh: publish command found: "npm publish --access public"'])
    expect(
      publishCommandsIn(
        'packages/core/package.json',
        JSON.stringify({ scripts: { release: 'changeset publish', build: 'tsc' } }),
      ),
    ).toEqual([
      'packages/core/package.json: publish command found in scripts.release: "changeset publish"',
    ])
    expect(publishCommandsIn('scripts/build.ts', 'console.log("built")\n')).toEqual([])
  })
})

describe('checkWorkflow, expression contexts', () => {
  // GitHub refuses the whole file ("Unrecognized named-value: 'runner'") when the runner context
  // is used outside steps; found on the first push of release.yml (2026-12-02).
  it('refuses the runner context outside steps, in any workflow', () => {
    const jobEnv = workflow.replace(
      '    steps:',
      '    env:\n      RUNNER_ENVIRONMENT: ${{ runner.environment }}\n    steps:',
    )
    expect(checkWorkflow(jobEnv)).toEqual([
      'line 9: the runner context is only available inside steps',
    ])
  })

  it('accepts the runner context inside a step', () => {
    const stepEnv = workflow.replace(
      '      - run: scripts/ci-local.sh dco',
      '      - run: scripts/ci-local.sh dco\n        env:\n          RUNNER_ENVIRONMENT: ${{ runner.environment }}',
    )
    expect(checkWorkflow(stepEnv)).toEqual([])
  })
})
