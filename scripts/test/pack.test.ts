// SPDX-License-Identifier: CECILL-C
// The packed tarballs are what a consumer installs: they are checked before any publication
// (plan task P-T4). The tarballs here are built in memory, so nothing is written to disk.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  bareEntries,
  checkBareMain,
  checkLockstep,
  checkPacked,
  checkReleaseDependencies,
  consumerEntries,
  type Packed,
  readTarball,
  releasedPackages,
} from '../lib/pack.ts'

/** A minimal ustar archive, gzipped, as `bun pm pack` and `npm pack` produce. */
function tarball(files: Record<string, string>, types: Record<string, string> = {}): Uint8Array {
  const blocks: Uint8Array[] = []
  const encoder = new TextEncoder()
  for (const [path, text] of Object.entries(files)) {
    const body = encoder.encode(text)
    const header = new Uint8Array(512)
    const field = (offset: number, value: string) => header.set(encoder.encode(value), offset)
    field(0, path)
    field(100, '0000644\0')
    field(124, `${body.length.toString(8).padStart(11, '0')}\0`)
    field(136, '00000000000\0')
    field(148, '        ')
    field(156, types[path] ?? '0')
    field(257, 'ustar\0')
    field(263, '00')
    const sum = header.reduce((total, byte) => total + byte, 0)
    field(148, `${sum.toString(8).padStart(6, '0')}\0 `)
    blocks.push(header, body, new Uint8Array((512 - (body.length % 512)) % 512))
  }
  blocks.push(new Uint8Array(1024))
  const size = blocks.reduce((total, block) => total + block.length, 0)
  const archive = new Uint8Array(size)
  let offset = 0
  for (const block of blocks) {
    archive.set(block, offset)
    offset += block.length
  }
  return gzipSync(archive)
}

const LICENCES = { 'package/LICENSE': 'en', 'package/LICENSE.fr': 'fr' }

const manifest = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    name: '@belisama/blocks',
    version: '0.1.0',
    license: 'CECILL-C',
    type: 'module',
    exports: {
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
      './style.css': './dist/style.css',
    },
    dependencies: { 'prosemirror-state': '1.4.4' },
    peerDependencies: { '@belisama/core': '0.1.0' },
    repository: {
      type: 'git',
      url: 'git+https://github.com/belenos-org/belisama.git',
      directory: 'packages/blocks',
    },
    ...overrides,
  })

const good = (): Record<string, string> => ({
  'package/package.json': manifest(),
  'package/README.md': '# blocks',
  ...LICENCES,
  'package/dist/index.js':
    "// SPDX-License-Identifier: CECILL-C\nimport { x } from '@belisama/core'\nimport { EditorState } from 'prosemirror-state'\nimport { y } from './y.js'\n",
  'package/dist/index.d.ts': "import type { Plugin } from 'prosemirror-state'\n",
  'package/dist/y.js': 'export const y = 1\n',
  'package/dist/style.css': '.a{}',
})

const pack = (files: Record<string, string>): Packed => readTarball(tarball(files))
const reasons = (files: Record<string, string>) => checkPacked(pack(files)).map((v) => v.reason)

describe('readTarball', () => {
  it('reads the manifest and every file under package/', () => {
    const packed = pack(good())
    expect(packed.manifest.name).toBe('@belisama/blocks')
    expect([...packed.files.keys()].sort()).toEqual([
      'LICENSE',
      'LICENSE.fr',
      'README.md',
      'dist/index.d.ts',
      'dist/index.js',
      'dist/style.css',
      'dist/y.js',
      'package.json',
    ])
    expect(packed.files.get('dist/y.js')).toBe('export const y = 1\n')
  })

  it('refuses entries other than files and directories, such as links and pax headers', () => {
    for (const type of ['1', '2', 'x', 'g', 'L']) {
      expect(
        () =>
          readTarball(tarball({ ...good(), 'package/dist/odd': '' }, { 'package/dist/odd': type })),
        type,
      ).toThrow(
        `the tarball holds package/dist/odd of type ${type}: only files and directories are allowed`,
      )
    }
    expect(() =>
      readTarball(tarball({ ...good(), 'package/dist/sub/': '' }, { 'package/dist/sub/': '5' })),
    ).not.toThrow()
  })

  it('refuses an archive without a package.json', () => {
    expect(() => readTarball(tarball({ 'package/README.md': '#' }))).toThrow(
      'the tarball has no package/package.json',
    )
  })
})

describe('checkPacked', () => {
  it('accepts a well-formed tarball', () => {
    expect(reasons(good())).toEqual([])
  })

  it('refuses ranges that only mean something inside the workspace', () => {
    const files = good()
    files['package/package.json'] = manifest({
      dependencies: { 'prosemirror-state': 'workspace:*', a: 'link:../a', b: 'file:../b' },
      peerDependencies: { '@belisama/core': 'workspace:^' },
      optionalDependencies: { c: 'catalog:' },
    })
    expect(reasons(files)).toEqual([
      'dependencies.prosemirror-state is "workspace:*", which only resolves inside the workspace',
      'dependencies.a is "link:../a", which only resolves inside the workspace',
      'dependencies.b is "file:../b", which only resolves inside the workspace',
      'peerDependencies.@belisama/core is "workspace:^", which only resolves inside the workspace',
      'optionalDependencies.c is "catalog:", which only resolves inside the workspace',
    ])
  })

  it('refuses ranges that do not come from the registry', () => {
    const files = good()
    files['package/package.json'] = manifest({
      dependencies: {
        a: 'git+https://example.com/a.git',
        b: 'github:user/b',
        c: 'https://example.com/c.tgz',
        d: 'npm:other@1.0.0',
        e: '*',
        f: 'latest',
        'prosemirror-state': '^1.4.4',
      },
      peerDependencies: { '@belisama/core': '' },
    })
    expect(reasons(files)).toEqual([
      'dependencies.a is "git+https://example.com/a.git", which is not a version range on the registry',
      'dependencies.b is "github:user/b", which is not a version range on the registry',
      'dependencies.c is "https://example.com/c.tgz", which is not a version range on the registry',
      'dependencies.d is "npm:other@1.0.0", which is not a version range on the registry',
      'dependencies.e is "*", which is not a version range on the registry',
      'dependencies.f is "latest", which is not a version range on the registry',
      'peerDependencies.@belisama/core is "", which is not a version range on the registry',
    ])
  })

  it('names missing licence, readme and export targets', () => {
    const files = good()
    delete files['package/LICENSE.fr']
    delete files['package/README.md']
    delete files['package/dist/style.css']
    expect(reasons(files)).toEqual([
      'README.md is missing',
      'LICENSE.fr is missing',
      'exports["./style.css"] points to ./dist/style.css, which is not in the tarball',
    ])
  })

  it('names export targets in nested conditions', () => {
    const files = good()
    delete files['package/dist/index.d.ts']
    expect(reasons(files)).toEqual([
      'exports["."].types points to ./dist/index.d.ts, which is not in the tarball',
    ])
  })

  it('refuses files that a consumer must not receive', () => {
    const files = {
      ...good(),
      'package/dist/.tsbuildinfo': '{}',
      'package/src/index.ts': '',
      'package/test/a.test.ts': '',
      'package/.npmrc': '',
    }
    expect(reasons(files)).toEqual([
      '.npmrc is shipped: only package.json, README.md, CHANGELOG.md, the licences and dist/ may be',
      'dist/.tsbuildinfo is shipped: build state is not for consumers',
      'src/index.ts is shipped: only package.json, README.md, CHANGELOG.md, the licences and dist/ may be',
      'test/a.test.ts is shipped: only package.json, README.md, CHANGELOG.md, the licences and dist/ may be',
    ])
  })

  it('refuses imports of packages the manifest does not declare', () => {
    const files = good()
    files['package/dist/index.js'] +=
      "import 'prosemirror-view'\nimport { a } from '@scope/x/deep'\n"
    files['package/dist/index.d.ts'] += "export type V = import('prosemirror-model').Node\n"
    expect(reasons(files)).toEqual([
      'dist/index.d.ts imports prosemirror-model, which is not a dependency or a peer dependency',
      'dist/index.js imports prosemirror-view, which is not a dependency or a peer dependency',
      'dist/index.js imports @scope/x/deep, which is not a dependency or a peer dependency',
    ])
  })

  it('refuses install scripts, a missing licence field and a missing version', () => {
    const files = good()
    files['package/package.json'] = manifest({
      license: undefined,
      version: '',
      scripts: { postinstall: 'node x', build: 'tsc' },
    })
    expect(reasons(files)).toEqual([
      'version is missing',
      'license must be "CECILL-C"',
      "scripts.postinstall runs on the consumer's machine: no install scripts",
    ])
  })
})

describe('checkLockstep', () => {
  const core = (version: string) =>
    pack({
      ...good(),
      'package/package.json': manifest({ name: '@belisama/core', version, peerDependencies: {} }),
    })

  it('accepts ranges that select the packed version of each @belisama package', () => {
    expect(checkLockstep([core('0.1.0'), pack(good())])).toEqual([])
    const caret = pack({
      ...good(),
      'package/package.json': manifest({ peerDependencies: { '@belisama/core': '^0.1.0' } }),
    })
    expect(checkLockstep([core('0.1.0'), caret])).toEqual([])
  })

  it('names a range that misses the packed version', () => {
    expect(
      checkLockstep([core('0.2.0'), pack(good())]).map((v) => `${v.package}: ${v.reason}`),
    ).toEqual([
      '@belisama/blocks: peerDependencies.@belisama/core is "0.1.0", but @belisama/core is packed at 0.2.0',
    ])
  })
})

describe('consumerEntries', () => {
  it('lists the script entries a consumer can import, without stylesheets', () => {
    expect(
      consumerEntries({
        name: '@belisama/core',
        exports: { '.': {}, './markdown': {}, './html': {}, './style.css': './dist/style.css' },
      }),
    ).toEqual(['@belisama/core', '@belisama/core/markdown', '@belisama/core/html'])
  })
})

describe('bareEntries (ADR 0005, amendment 11)', () => {
  const ai = (lugosTypes: string, indexScript = "export * from './ports.js'\n"): Packed => ({
    manifest: {
      name: '@belisama/ai',
      exports: {
        '.': { types: './dist/index.d.ts', default: './dist/index.js' },
        './lugos': { types: './dist/lugos.d.ts', default: './dist/lugos.js' },
      },
      peerDependencies: { '@belisama/core': '^0.1.0', '@lugos/core': '^0.9.0' },
      peerDependenciesMeta: { '@lugos/core': { optional: true } },
    },
    files: new Map([
      ['dist/index.js', indexScript],
      ['dist/index.d.ts', "export type { AskPort } from './ports.js'\n"],
      ['dist/lugos.js', 'export const askFromLugos = () => {}\n'],
      ['dist/lugos.d.ts', lugosTypes],
    ]),
  })

  it('leaves out the optional peers and the entries whose files import one', () => {
    expect(bareEntries(ai("import type { ModelPort } from '@lugos/core'\n"))).toEqual({
      optional: ['@lugos/core'],
      entries: ['@belisama/ai'],
    })
  })

  it('keeps an entry that names no optional peer, and leaves a package without one whole', () => {
    expect(bareEntries(ai('export declare const askFromLugos: () => void\n'))).toEqual({
      optional: ['@lugos/core'],
      entries: ['@belisama/ai', '@belisama/ai/lugos'],
    })
    expect(bareEntries(ai('', "import { x } from '@lugos/core'\n"))).toEqual({
      optional: ['@lugos/core'],
      entries: ['@belisama/ai/lugos'],
    })
    expect(
      bareEntries({
        manifest: { name: '@belisama/core', exports: { '.': './dist/index.js' } },
        files: new Map([['dist/index.js', "import 'prosemirror-model'\n"]]),
      }),
    ).toEqual({ optional: [], entries: ['@belisama/core'] })
  })

  it('refuses a main entry that imports an optional peer: a host without it could not import the package', () => {
    expect(checkBareMain(ai("import type { ModelPort } from '@lugos/core'\n"))).toEqual([])
    expect(checkBareMain(ai('', "import { x } from '@lugos/core'\n"))).toEqual([
      {
        package: '@belisama/ai',
        reason:
          'the main entry imports an optional peer (@lugos/core): a host without it could not import @belisama/ai',
      },
    ])
  })
})

describe('checkPacked in release mode (ADR 0006, section 1)', () => {
  const release = (overrides: Record<string, unknown>, changelog = true) => {
    const files = good()
    files['package/package.json'] = manifest(overrides)
    if (changelog) files['package/CHANGELOG.md'] = '# @belisama/blocks\n'
    return checkPacked(pack(files), { release: true }).map((v) => v.reason)
  }

  it('accepts a versioned, public tarball with its changelog', () => {
    expect(release({})).toEqual([])
  })

  it('requires the repository that provenance checks, and no publishConfig', () => {
    expect(
      release({
        repository: { type: 'git', url: 'git+https://github.com/someone/fork.git' },
        publishConfig: { registry: 'https://example.com' },
      }),
    ).toEqual([
      'repository must be {"type":"git","url":"git+https://github.com/belenos-org/belisama.git","directory":"packages/<name>"}',
      'publishConfig is set: publication settings belong to the release workflow',
    ])
    expect(
      release({
        repository: { type: 'git', url: 'git+https://github.com/belenos-org/belisama.git' },
      }),
    ).toEqual([
      'repository must be {"type":"git","url":"git+https://github.com/belenos-org/belisama.git","directory":"packages/<name>"}',
    ])
  })

  it('refuses the placeholder version, a private manifest and a missing changelog', () => {
    expect(release({ version: '0.0.0', private: true }, false)).toEqual([
      'version 0.0.0 is the unpublished placeholder: run changeset version',
      'private is true: lift it in the release commit',
      'CHANGELOG.md is missing',
    ])
  })

  it('ignores those rules outside release mode', () => {
    const files = good()
    files['package/package.json'] = manifest({ version: '0.0.0', private: true })
    expect(checkPacked(pack(files)).map((v) => v.reason)).toEqual([])
  })
})

describe('releasedPackages (ADR 0006, section 3)', () => {
  it('a release packs the packages of the Changesets fixed groups only: ai and vue wait for their own decision', () => {
    const config = { fixed: [['@belisama/core', '@belisama/blocks']], ignore: ['@belisama/ai'] }
    expect([...releasedPackages(config)]).toEqual(['@belisama/core', '@belisama/blocks'])
    const repository = JSON.parse(
      readFileSync(new URL('../../.changeset/config.json', import.meta.url), 'utf8'),
    )
    expect([...releasedPackages(repository)]).toEqual(['@belisama/core', '@belisama/blocks'])
    expect(repository.ignore).toEqual(['@belisama/ai', '@belisama/vue'])
  })

  it('reads nothing from a malformed configuration', () => {
    for (const config of [null, 'x', {}, { fixed: 'x' }, { fixed: [['a', 1], 'b'] }]) {
      expect([...releasedPackages(config)].every((name) => typeof name === 'string')).toBe(true)
    }
    expect([...releasedPackages({ fixed: [['a', 1], 'b'] })]).toEqual(['a'])
  })
})

describe('checkReleaseDependencies (ADR 0006, section 7, note of 2026-12-02)', () => {
  const core = (version: string, exports: Record<string, unknown> = { '.': {} }) =>
    pack({
      ...good(),
      'package/package.json': manifest({
        name: '@belisama/core',
        version,
        exports,
        peerDependencies: {},
      }),
      'package/dist/index.js': 'export const x = 1\n',
    })
  const ai = (version: string, range: string) =>
    pack({
      ...good(),
      'package/package.json': manifest({
        name: '@belisama/ai',
        version,
        exports: { '.': {} },
        dependencies: {},
        peerDependencies: { '@belisama/core': range },
      }),
      'package/dist/index.js':
        "import { x } from '@belisama/core'\nimport { dictation } from '@belisama/core/dictation'\n",
      'package/dist/index.d.ts':
        "import type { Suggestion } from '@belisama/core/suggestions'\nimport type { Editor } from '@belisama/core'\n",
    })
  const blocks = () =>
    pack({
      ...good(),
      'package/package.json': manifest({ peerDependencies: { '@belisama/core': '^0.1.0' } }),
    })
  const subpaths = { '.': {}, './suggestions': {}, './dictation': {}, './style.css': 'x' }
  const named = (packed: Packed[]) =>
    checkReleaseDependencies(packed).map((v) => `${v.package}: ${v.reason}`)

  it('accepts core and blocks released together at 0.1.0, and a dependent whose subpaths exist', () => {
    expect(named([core('0.1.0'), blocks()])).toEqual([])
    expect(named([core('0.2.0', subpaths), ai('0.2.0', '^0.2.0')])).toEqual([])
  })

  it('refuses an import of a subpath that the core packed beside it does not export', () => {
    expect(named([core('0.2.0'), ai('0.2.0', '^0.2.0')])).toEqual([
      '@belisama/ai: dist/index.d.ts imports @belisama/core/suggestions, which @belisama/core@0.2.0 packed beside it does not export',
      '@belisama/ai: dist/index.js imports @belisama/core/dictation, which @belisama/core@0.2.0 packed beside it does not export',
    ])
  })

  it('refuses a dependent released without its @belisama dependency, or against an older one', () => {
    expect(named([ai('0.2.0', '^0.2.0')])).toEqual([
      '@belisama/ai: peerDependencies.@belisama/core is "^0.2.0", but @belisama/core is not packed in this release: a release packs every @belisama package that a released one depends on',
    ])
    expect(named([core('0.1.0', subpaths), ai('0.2.0', '^0.1.0')])).toEqual([
      '@belisama/ai: peerDependencies.@belisama/core admits 0.1.0 first, not 0.2.0, the version of this release: a released package never depends on an older @belisama release',
    ])
  })
})
