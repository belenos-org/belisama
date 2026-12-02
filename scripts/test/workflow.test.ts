// SPDX-License-Identifier: CECILL-C
// The CI definition pins what it runs, never publishes and checks the DCO (ADR 0001, section 9).
import { describe, expect, it } from 'vitest'
import { checkImagePins, checkWorkflow, publishCommandsIn } from '../lib/workflow.ts'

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
    ])
    expect(checkImagePins('    container: node:22')).toEqual([
      'image "node:22" is not pinned by digest',
    ])
    expect(checkImagePins('      image: postgres:17')).toEqual([
      'image "postgres:17" is not pinned by digest',
    ])
    expect(checkWorkflow(`${workflow}      - uses: docker://alpine:3\n`)).toEqual([
      'image "alpine:3" is not pinned by digest',
    ])
  })

  it('accepts a pinned image in a container block', () => {
    expect(checkImagePins(`    container:\n      image: node:22@${DIGEST}\n`)).toEqual([])
  })

  it('accepts a docker action pinned by digest', () => {
    expect(checkWorkflow(`${workflow}      - uses: docker://alpine:3@${DIGEST}\n`)).toEqual([])
  })

  it('refuses an image without a digest', () => {
    expect(checkImagePins("IMAGE='docker.io/oven/bun:1.4.5-slim'")).toEqual([
      'image "docker.io/oven/bun:1.4.5-slim" is not pinned by digest',
    ])
  })
})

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
          NPM_TOKEN: \${{ secrets.NPM_TOKEN }}
        run: |
          npm publish ./tarballs/belisama-core-$VERSION.tgz --access public --provenance
`
// biome-ignore-end lint/suspicious/noTemplateCurlyInString: GitHub Actions expression syntax

describe('checkWorkflow on release.yml (ADR 0006, section 5)', () => {
  const check = (text: string) => checkWorkflow(text, 'release.yml')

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

  it('keeps the token, the OIDC permission, the environment and publishing out of other jobs', () => {
    const leaky = release.replace(
      '      - run: scripts/ci-local.sh all\n',
      '    environment: npm\n      - run: npm publish ./x.tgz\n        env:\n          T: $' +
        '{{ secrets.NPM_TOKEN }}\n      id-token: write\n',
    )
    expect(check(leaky)).toEqual([
      'job pack: an environment is only for the publish job',
      'job pack: publish command found: "npm publish ./x.tgz"',
      'job pack: NPM_TOKEN is only for the publish job',
      'job pack: id-token: write is only for the publish job',
    ])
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
      'job sneaky: NPM_TOKEN is only for the publish job',
    ])
    expect(check(`${release}  odd: { runs-on: x }\n`)).toEqual([
      'release.yml: cannot read the job line "  odd: { runs-on: x }"',
    ])
  })

  it('refuses the token at the top level and a quoted extra trigger', () => {
    expect(
      check(release.replace('permissions: {}\n', 'permissions: {}\nenv:\n  NPM_TOKEN: x\n')),
    ).toEqual(['top level: NPM_TOKEN is only for the publish job'])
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
