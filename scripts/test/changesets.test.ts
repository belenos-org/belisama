// SPDX-License-Identifier: CECILL-C
// In 0.x a breaking change is a `minor` changeset: Changesets would turn `major` on 0.1.0 into
// 1.0.0 (ADR 0006, section 3).
import { describe, expect, it } from 'vitest'
import { checkChangesets, skippedPackages } from '../lib/changesets.ts'

const versions = new Map([
  ['@belisama/core', '0.1.0'],
  ['@belisama/blocks', '0.1.0'],
])
const changeset = (body: string) => ({ path: '.changeset/brave-cats.md', content: body })

describe('checkChangesets', () => {
  it('accepts minor and patch changesets in 0.x, and the README', () => {
    expect(
      checkChangesets(
        [
          changeset(
            '---\n"@belisama/core": minor\n\'@belisama/blocks\': patch\n---\n\nBreak the API.\n',
          ),
          { path: '.changeset/README.md', content: '# Changesets\n---\nmajor\n' },
        ],
        versions,
      ),
    ).toEqual([])
  })

  it('refuses a major changeset for a package below 1.0.0', () => {
    expect(
      checkChangesets([changeset('---\n"@belisama/blocks": major\n---\n\nx\n')], versions),
    ).toEqual([
      {
        path: '.changeset/brave-cats.md',
        reason:
          '@belisama/blocks is at 0.1.0: record a breaking change as "minor" until 1.0.0, not "major"',
      },
    ])
  })

  it('accepts a major changeset at 1.0.0 or later, and names an unknown package', () => {
    const stable = new Map([['@belisama/core', '1.2.0']])
    expect(checkChangesets([changeset('---\n"@belisama/core": major\n---\n')], stable)).toEqual([])
    expect(checkChangesets([changeset('---\n"@belisama/nope": patch\n---\n')], stable)).toEqual([
      {
        path: '.changeset/brave-cats.md',
        reason: '@belisama/nope is not a package of the workspace',
      },
    ])
  })

  it('reads quoted bumps and comments, and names a line it cannot read', () => {
    expect(
      checkChangesets(
        [
          changeset(
            '---\n\'@belisama/core\': major # breaking\n"@belisama/blocks": "major"\n@belisama/core minor\n---\n',
          ),
        ],
        versions,
      ).map((v) => v.reason),
    ).toEqual([
      '@belisama/core is at 0.1.0: record a breaking change as "minor" until 1.0.0, not "major"',
      '@belisama/blocks is at 0.1.0: record a breaking change as "minor" until 1.0.0, not "major"',
      'cannot read "@belisama/core minor": write "<package>": major, minor or patch',
    ])
  })

  it('refuses a changeset without front matter', () => {
    expect(checkChangesets([changeset('just text\n')], versions)).toEqual([
      {
        path: '.changeset/brave-cats.md',
        reason: 'no front matter (---) naming packages and bumps',
      },
    ])
  })

  it('refuses a changeset mixing a package Changesets ignores with one it versions', () => {
    const all = new Map([...versions, ['@belisama/ai', '0.0.0']])
    const skipped = new Set(['@belisama/ai'])
    expect(
      checkChangesets(
        [
          changeset('---\n"@belisama/ai": patch\n"@belisama/core": patch\n---\n'),
          { path: '.changeset/ai-only.md', content: '---\n"@belisama/ai": minor\n---\n' },
        ],
        all,
        skipped,
      ),
    ).toEqual([
      {
        path: '.changeset/brave-cats.md',
        reason:
          'names @belisama/ai, which Changesets ignores, with @belisama/core, which it versions: `changeset version` refuses a mixed changeset; write one for each',
      },
    ])
  })
})

describe('skippedPackages', () => {
  const manifests = [
    { name: '@belisama/core', version: '0.1.0' },
    { name: '@belisama/ai', version: '0.0.0', private: true },
    { name: '@belisama/blocks', version: '0.1.0' },
  ]

  it('names the ignored packages, and the private ones when private packages are not versioned', () => {
    const config = { ignore: ['@belisama/ai'], privatePackages: { version: true, tag: false } }
    expect(skippedPackages(config, manifests)).toEqual({
      skipped: new Set(['@belisama/ai']),
      problems: [],
    })
    expect(skippedPackages({ privatePackages: { version: false } }, manifests).skipped).toEqual(
      new Set(['@belisama/ai']),
    )
    expect(skippedPackages({}, manifests).skipped).toEqual(new Set())
  })

  it('refuses an ignore entry it cannot read as a package name, such as a glob', () => {
    expect(skippedPackages({ ignore: ['@belisama/*', 7] }, manifests).problems).toEqual([
      'cannot read the ignore entry "@belisama/*": name each package',
      'cannot read the ignore entry 7: name each package',
    ])
  })
})
