// SPDX-License-Identifier: CECILL-C
// The licence allow-list, the named argparse exception, the @tiptap-pro deny-list and the
// registry rules (ADR 0001, section 7).
import { describe, expect, it } from 'vitest'
import {
  checkBunfig,
  checkLicences,
  checkNpmrc,
  entriesFromBunLock,
  entriesFromBunReport,
  isLicenceAllowed,
  NAMED_EXCEPTIONS,
} from '../lib/licences.ts'

describe('licence expressions', () => {
  it('accepts every licence of the allow-list', () => {
    for (const id of [
      'MIT',
      'Apache-2.0',
      'BSD-2-Clause',
      'BSD-3-Clause',
      'ISC',
      '0BSD',
      'CECILL-B',
      'CECILL-C',
    ]) {
      expect(isLicenceAllowed(id), id).toBe(true)
    }
  })

  it('refuses a licence outside the allow-list', () => {
    for (const id of [
      'MPL-2.0',
      'GPL-3.0-only',
      'AGPL-3.0-or-later',
      'LGPL-2.1-only',
      'SSPL-1.0',
      'BUSL-1.1',
      'Elastic-2.0',
      'PSF-2.0',
      'Python-2.0',
    ]) {
      expect(isLicenceAllowed(id), id).toBe(false)
    }
  })

  it('refuses missing, unknown and non-SPDX values', () => {
    for (const value of [
      undefined,
      null,
      '',
      'UNLICENSED',
      'SEE LICENSE IN LICENSE.md',
      'UNKNOWN',
      'Commercial',
      42,
      { type: 'MIT' },
    ]) {
      expect(isLicenceAllowed(value), String(value)).toBe(false)
    }
  })

  it('accepts an OR expression when one side is allowed', () => {
    expect(isLicenceAllowed('MIT OR Apache-2.0')).toBe(true)
    expect(isLicenceAllowed('GPL-3.0-only OR MIT')).toBe(true)
    expect(isLicenceAllowed('(MIT OR GPL-3.0-only) AND Apache-2.0')).toBe(true)
  })

  it('refuses an OR expression when no side is allowed', () => {
    expect(isLicenceAllowed('GPL-3.0-only OR MPL-2.0')).toBe(false)
  })

  it('refuses an AND expression when one side is not allowed', () => {
    expect(isLicenceAllowed('MIT AND GPL-3.0-only')).toBe(false)
    expect(isLicenceAllowed('(MIT OR Apache-2.0) AND MPL-2.0')).toBe(false)
  })

  it('refuses a licence exception, which needs a human decision', () => {
    expect(isLicenceAllowed('Apache-2.0 WITH LLVM-exception')).toBe(false)
  })

  it('refuses a malformed expression', () => {
    expect(isLicenceAllowed('MIT OR')).toBe(false)
    expect(isLicenceAllowed('(MIT')).toBe(false)
    expect(isLicenceAllowed('MIT)')).toBe(false)
  })
})

describe('checkLicences', () => {
  it('reports nothing for an allowed tree', () => {
    expect(checkLicences([{ name: 'a', license: 'MIT' }], [{ name: 'a', registry: '' }])).toEqual(
      [],
    )
  })

  it('names the package whose licence is not allowed, missing or unknown', () => {
    expect(
      checkLicences(
        [
          { name: 'lightningcss', license: 'MPL-2.0' },
          { name: 'no-licence', license: undefined },
          { name: 'proprietary', license: 'UNLICENSED' },
        ],
        [],
      ),
    ).toEqual([
      { name: 'lightningcss', reason: 'licence "MPL-2.0" is not in the allow-list' },
      { name: 'no-licence', reason: 'licence undefined is not in the allow-list' },
      { name: 'proprietary', reason: 'licence "UNLICENSED" is not in the allow-list' },
    ])
  })

  it('refuses any @tiptap-pro package, even under an allowed licence', () => {
    const violations = checkLicences(
      [
        { name: '@tiptap-pro/extension-ai', license: 'MIT' },
        { name: '@tiptap-pro/extension-comments', license: 'UNLICENSED' },
        { name: '@tiptap/core', license: 'MIT' },
        { name: '@tiptap-professional/x', license: 'MIT' },
      ],
      [],
    )
    expect(violations).toEqual([
      { name: '@tiptap-pro/extension-ai', reason: 'package name is on the deny-list' },
      { name: '@tiptap-pro/extension-comments', reason: 'package name is on the deny-list' },
    ])
  })

  it('refuses a @tiptap-pro package found only in the lockfile', () => {
    expect(checkLicences([], [{ name: '@tiptap-pro/extension-ai', registry: '' }])).toEqual([
      { name: '@tiptap-pro/extension-ai', reason: 'package name is on the deny-list (bun.lock)' },
    ])
  })

  it('refuses a package resolved from another registry', () => {
    expect(
      checkLicences(
        [{ name: 'a', license: 'MIT' }],
        [
          { name: 'a', registry: 'https://registry.tiptap.dev/' },
          { name: 'b', registry: 'https://registry.npmjs.org' },
          { name: 'c', registry: 'https://registry.npmjs.org/' },
        ],
      ),
    ).toEqual([
      {
        name: 'a',
        reason: 'resolved from another registry: https://registry.tiptap.dev/ (bun.lock)',
      },
    ])
  })
})

describe('the named argparse exception (decision of 2026-11-29, 22:13)', () => {
  it('is the only named exception', () => {
    expect(NAMED_EXCEPTIONS.map(({ name, license }) => `${name} ${license}`)).toEqual([
      'argparse PSF-2.0',
    ])
  })

  it('accepts argparse declared PSF-2.0', () => {
    expect(checkLicences([{ name: 'argparse', license: 'PSF-2.0' }], [])).toEqual([])
  })

  it('refuses any other package declared PSF-2.0', () => {
    expect(
      checkLicences(
        [
          { name: 'argparse-ng', license: 'PSF-2.0' },
          { name: '@scope/argparse', license: 'PSF-2.0' },
          { name: 'python-ish', license: 'PSF-2.0' },
        ],
        [],
      ).map(({ name }) => name),
    ).toEqual(['argparse-ng', '@scope/argparse', 'python-ish'])
  })

  it('refuses argparse under any other licence that is not allowed', () => {
    for (const license of ['Python-2.0', 'GPL-3.0-only', 'PSF-2.0 AND GPL-3.0-only', undefined]) {
      expect(checkLicences([{ name: 'argparse', license }], []), String(license)).toEqual([
        { name: 'argparse', reason: `licence ${JSON.stringify(license)} is not in the allow-list` },
      ])
    }
  })
})

describe('registry configuration', () => {
  it('accepts an .npmrc that only names the default registry or sets unrelated options', () => {
    const npmrc = '# comment\nregistry=https://registry.npmjs.org/\nsave-exact=true\n'
    expect(checkNpmrc('.npmrc', npmrc)).toEqual([])
  })

  it('refuses an extra or scoped registry, a Tiptap token and credentials', () => {
    const npmrc = [
      'registry=https://npm.example.com/',
      '@tiptap-pro:registry=https://registry.tiptap.dev/',
      '@acme:registry=https://npm.acme.test/',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: .npmrc syntax for an environment variable
      '//registry.tiptap.dev/:_authToken=${TIPTAP_PRO_TOKEN}',
      '//registry.npmjs.org/:_authToken=abc',
      '; registry=https://ignored.example/',
    ].join('\n')
    expect(checkNpmrc('packages/core/.npmrc', npmrc)).toEqual([
      {
        name: 'packages/core/.npmrc',
        reason: 'an extra registry is forbidden: registry',
      },
      {
        name: 'packages/core/.npmrc',
        reason: 'a Tiptap private registry or token is forbidden: @tiptap-pro:registry',
      },
      { name: 'packages/core/.npmrc', reason: 'a scoped registry is forbidden: @acme:registry' },
      {
        name: 'packages/core/.npmrc',
        reason:
          'a Tiptap private registry or token is forbidden: //registry.tiptap.dev/:_authToken',
      },
      {
        name: 'packages/core/.npmrc',
        reason: 'credentials are forbidden: //registry.npmjs.org/:_authToken',
      },
    ])
  })

  it('refuses a TIPTAP_PRO_TOKEN on its own', () => {
    expect(checkNpmrc('.npmrc', 'TIPTAP_PRO_TOKEN=x')).toHaveLength(1)
  })

  it('accepts the repository bunfig.toml and refuses registries and scopes in a bunfig.toml', () => {
    expect(checkBunfig('bunfig.toml', 'telemetry = false\n\n[install]\nexact = true\n')).toEqual([])
    expect(
      checkBunfig('bunfig.toml', '[install]\nregistry = "https://registry.npmjs.org/"\n'),
    ).toEqual([])
    expect(
      checkBunfig(
        'bunfig.toml',
        '[install]\nregistry = "https://npm.example.com/"\n[install.scopes]\n"@tiptap-pro" = { token = "$TIPTAP_PRO_TOKEN" }\n',
      ).map(({ reason }) => reason),
    ).toEqual([
      'an extra registry is forbidden: registry = "https://npm.example.com/"',
      'a scoped registry is forbidden: [install.scopes]',
      'a Tiptap private registry or token is forbidden: "@tiptap-pro" = { token = "$TIPTAP_PRO_TOKEN" }',
    ])
  })
})

describe('inputs', () => {
  it('reads the licence of each package from `bun pm licenses --json`', () => {
    const report = {
      MIT: [{ name: 'a', versions: ['1.0.0'], license: 'MIT' }],
      'MIT OR Apache-2.0': [{ name: 'b', versions: ['2.0.0'], license: 'MIT OR Apache-2.0' }],
      UNKNOWN: [{ name: 'c', versions: ['3.0.0'] }],
    }
    expect(entriesFromBunReport(report)).toEqual([
      { name: 'a', license: 'MIT' },
      { name: 'b', license: 'MIT OR Apache-2.0' },
      { name: 'c', license: 'UNKNOWN' },
    ])
  })

  it('lists every resolved package of bun.lock with its registry, trailing commas included', () => {
    const lock = `{
      "lockfileVersion": 2,
      "packages": {
        "@belisama/core": ["@belisama/core@workspace:packages/core"],
        "@biomejs/biome": ["@biomejs/biome@2.6.9", "", { "optionalDependencies": { "@biomejs/cli-win32-x64": "2.6.9", }, }, "sha512-x"],
        "@biomejs/cli-win32-x64": ["@biomejs/cli-win32-x64@2.6.9", "", { "os": "win32", }, "sha512-y"],
        "@tiptap-pro/extension-ai": ["@tiptap-pro/extension-ai@3.0.0", "https://registry.tiptap.dev/", {}, "sha512-z"],
      },
    }`
    expect(entriesFromBunLock(lock)).toEqual([
      { name: '@belisama/core', registry: '' },
      { name: '@biomejs/biome', registry: '' },
      { name: '@biomejs/cli-win32-x64', registry: '' },
      { name: '@tiptap-pro/extension-ai', registry: 'https://registry.tiptap.dev/' },
    ])
  })

  it('refuses the planted lockfile end to end', () => {
    const lock = `{"packages": {"@tiptap-pro/extension-ai": ["@tiptap-pro/extension-ai@3.0.0", "https://registry.tiptap.dev/", {}, "sha512-z"]}}`
    expect(checkLicences([], entriesFromBunLock(lock)).map(({ reason }) => reason)).toEqual([
      'package name is on the deny-list (bun.lock)',
      'resolved from another registry: https://registry.tiptap.dev/ (bun.lock)',
    ])
  })
})
