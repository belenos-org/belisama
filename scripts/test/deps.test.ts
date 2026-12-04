// SPDX-License-Identifier: CECILL-C
// Packages depend only on the edges allowed in dependency-graph.json (ADR 0001, section 8).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkGraph,
  type Graph,
  isAiDependency,
  lockedVersions,
  lugosCycles,
  scanWorkspace,
  specifiersOf,
  validateGraph,
  type WorkspacePackage,
} from '../lib/deps.ts'

const graph: Graph = {
  packages: {
    '@belisama/core': { belisama: [], external: ['prosemirror-model'] },
    '@belisama/blocks': { belisama: ['@belisama/core'], external: [] },
    '@belisama/vue': { belisama: ['@belisama/core'], external: [], peer: ['vue'] },
  },
}

const core = (overrides: Partial<WorkspacePackage> = {}): WorkspacePackage => ({
  name: '@belisama/core',
  manifest: { exports: { '.': './src/index.ts' } },
  files: [],
  ...overrides,
})
const blocks = (overrides: Partial<WorkspacePackage> = {}): WorkspacePackage => ({
  name: '@belisama/blocks',
  manifest: { peerDependencies: { '@belisama/core': 'workspace:^' } },
  files: [],
  ...overrides,
})
const vue = (overrides: Partial<WorkspacePackage> = {}): WorkspacePackage => ({
  name: '@belisama/vue',
  manifest: { peerDependencies: { '@belisama/core': 'workspace:^', vue: '3' } },
  files: [],
  ...overrides,
})

describe('the repository graph', () => {
  it('FR-G4, NFR-S4: allows core exactly the prosemirror-* modules of ADR 0002, section 2, prosemirror-changeset (ADR 0005, section 8) and prosemirror-tables (ADR 0010, section 1)', () => {
    const repository = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../../dependency-graph.json'), 'utf8'),
    ) as Graph
    expect(repository.packages['@belisama/core']?.external).toEqual([
      'prosemirror-changeset',
      'prosemirror-commands',
      'prosemirror-gapcursor',
      'prosemirror-history',
      'prosemirror-inputrules',
      'prosemirror-keymap',
      'prosemirror-markdown',
      'prosemirror-model',
      'prosemirror-schema-basic',
      'prosemirror-schema-list',
      'prosemirror-state',
      'prosemirror-tables',
      'prosemirror-transform',
      'prosemirror-view',
    ])
  })

  it('is valid: core on prosemirror-*, blocks, vue and ai on core, vue as a peer', () => {
    const repository = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../../dependency-graph.json'), 'utf8'),
    ) as Graph
    expect(validateGraph(repository)).toEqual([])
    expect(Object.keys(repository.packages)).toEqual([
      '@belisama/core',
      '@belisama/blocks',
      '@belisama/vue',
      '@belisama/ai',
    ])
    expect(repository.packages['@belisama/vue']?.peer).toEqual(['vue'])
  })

  it('FR-AI5: ai depends on core and on @lugos/core as an optional peer only, no AI SDK (ADR 0005, amendment 11)', () => {
    const root = resolve(import.meta.dirname, '../..')
    const repository = JSON.parse(
      readFileSync(join(root, 'dependency-graph.json'), 'utf8'),
    ) as Graph
    expect(repository.packages['@belisama/ai']).toEqual({
      belisama: ['@belisama/core'],
      external: [],
      peer: ['@lugos/core'],
    })
    const manifest = JSON.parse(readFileSync(join(root, 'packages/ai/package.json'), 'utf8'))
    expect([manifest.dependencies, manifest.optionalDependencies]).toEqual([undefined, undefined])
    expect(manifest.peerDependencies).toEqual({
      '@belisama/core': 'workspace:^',
      '@lugos/core': '^0.9.0',
    })
    expect(manifest.peerDependenciesMeta).toEqual({ '@lugos/core': { optional: true } })
    expect([manifest.private, manifest.sideEffects, manifest.license]).toEqual([
      true,
      false,
      'CECILL-C',
    ])
    // No package depends on ai: it stays optional (ADR 0005, section 1).
    for (const [name, rules] of Object.entries(repository.packages)) {
      expect([name, rules.belisama.includes('@belisama/ai')]).toEqual([name, false])
    }
  })
})

describe('validateGraph', () => {
  it('refuses @lugos/* and AI SDKs in core, blocks and vue', () => {
    const planted: Graph = {
      packages: {
        '@belisama/core': { belisama: [], external: ['@lugos/core'] },
        '@belisama/blocks': { belisama: [], external: ['openai'] },
        '@belisama/vue': { belisama: [], external: [], peer: ['@ai-sdk/vue'] },
      },
    }
    expect(validateGraph(planted).map((v) => `${v.package}: ${v.reason}`)).toEqual([
      '@belisama/core: the graph allows @lugos/core, but @belisama/core must stay free of lugos and AI SDKs',
      '@belisama/blocks: the graph allows openai, but @belisama/blocks must stay free of lugos and AI SDKs',
      '@belisama/vue: the graph allows @ai-sdk/vue, but @belisama/vue must stay free of lugos and AI SDKs',
    ])
  })

  it('allows @lugos/core only as a peer of the AI package (ADR 0005, amendment 11)', () => {
    const planted: Graph = {
      packages: {
        '@belisama/ai': { belisama: [], external: ['@lugos/core'], peer: ['@lugos/agents'] },
        '@belisama/other': { belisama: [], external: [], peer: ['@lugos/core'] },
      },
    }
    expect(validateGraph(planted).map((v) => `${v.package}: ${v.reason}`)).toEqual([
      '@belisama/ai: the graph allows @lugos/core: only @belisama/ai may, and only @lugos/core as a peer (ADR 0005, amendment 11)',
      '@belisama/ai: the graph allows @lugos/agents: only @belisama/ai may, and only @lugos/core as a peer (ADR 0005, amendment 11)',
      '@belisama/other: the graph allows @lugos/core: only @belisama/ai may, and only @lugos/core as a peer (ADR 0005, amendment 11)',
    ])
    const allowed: Graph = {
      packages: { '@belisama/ai': { belisama: [], external: [], peer: ['@lugos/core'] } },
    }
    expect(validateGraph(allowed)).toEqual([])
  })

  it('refuses a third-party edge of core that is not a prosemirror-* module', () => {
    const planted: Graph = {
      packages: {
        '@belisama/core': { belisama: [], external: ['prosemirror-view', 'markdown-it'] },
      },
    }
    expect(validateGraph(planted)).toEqual([
      {
        package: '@belisama/core',
        reason: 'the graph allows markdown-it, but core may only depend on prosemirror-* modules',
      },
    ])
  })

  it('refuses an edge to a package outside the graph, a misplaced scope and a cycle', () => {
    const planted: Graph = {
      packages: {
        '@belisama/core': { belisama: ['@belisama/blocks'], external: [] },
        '@belisama/blocks': { belisama: ['@belisama/core', '@belisama/ai'], external: [] },
        '@belisama/vue': { belisama: [], external: ['@belisama/core'] },
      },
    }
    expect(validateGraph(planted).map((v) => v.reason)).toEqual([
      'the graph allows @belisama/ai, which is not a package of the graph',
      'the graph lists @belisama/core as a third-party package',
      'cycle: @belisama/core -> @belisama/blocks -> @belisama/core',
    ])
  })
})

describe('checkGraph', () => {
  it('accepts allowed edges and imports', () => {
    const files = [
      { path: 'src/index.ts', content: "import { packageName } from '@belisama/core'" },
    ]
    expect(checkGraph(graph, [core(), blocks({ files }), vue()])).toEqual([])
  })

  it('refuses a package missing from the graph (a new package, including ai, needs an ADR)', () => {
    expect(checkGraph(graph, [core(), { name: '@belisama/ai', manifest: {}, files: [] }])).toEqual([
      {
        package: '@belisama/ai',
        reason: 'not listed in dependency-graph.json (a new package needs an ADR)',
      },
    ])
  })

  it('refuses a workspace edge that is not allowed', () => {
    const manifest = { dependencies: { '@belisama/blocks': 'workspace:*' } }
    expect(checkGraph(graph, [core({ manifest }), blocks()])).toEqual([
      {
        package: '@belisama/core',
        reason: 'dependency on @belisama/blocks is not an allowed edge',
      },
    ])
  })

  it('refuses a third-party dependency outside the graph, in any runtime field', () => {
    for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
      const manifest = { [field]: { 'left-pad': '1.3.0' } }
      expect(checkGraph(graph, [core({ manifest })]), field).toEqual([
        { package: '@belisama/core', reason: 'dependency on left-pad is not an allowed edge' },
      ])
    }
  })

  it('requires vue to be a peer dependency of the Vue adapter', () => {
    const manifest = {
      peerDependencies: { '@belisama/core': 'workspace:^' },
      dependencies: { vue: '3.5.46' },
    }
    expect(checkGraph(graph, [core(), vue({ manifest })])).toEqual([
      { package: '@belisama/vue', reason: 'vue must be a peer dependency, not in dependencies' },
    ])
  })

  it('refuses vue in core and blocks', () => {
    const manifest = { peerDependencies: { vue: '3' } }
    expect(checkGraph(graph, [core({ manifest })])).toEqual([
      { package: '@belisama/core', reason: 'dependency on vue is not an allowed edge' },
    ])
  })

  it('refuses @lugos/* and AI SDKs in core, blocks and vue, development dependencies included', () => {
    const violations = checkGraph(graph, [
      core({ manifest: { devDependencies: { '@lugos/testing': '0.0.0' } } }),
      blocks({
        manifest: {
          peerDependencies: { '@belisama/core': 'workspace:^' },
          optionalDependencies: { '@anthropic-ai/sdk': '1.0.0' },
        },
      }),
      vue({
        files: [
          { path: 'test/a.test.ts', content: "import { Agent } from '@lugos/core'" },
          {
            path: 'src/A.vue',
            content: '<template/>\n<script setup lang="ts">import OpenAI from \'openai\'</script>',
          },
        ],
      }),
    ])
    expect(violations.map((v) => `${v.package}: ${v.reason}`)).toEqual([
      '@belisama/core: devDependencies has @lugos/testing: @belisama/core must stay free of lugos and AI SDKs',
      '@belisama/blocks: optionalDependencies has @anthropic-ai/sdk: @belisama/blocks must stay free of lugos and AI SDKs',
      '@belisama/vue: test/a.test.ts imports @lugos/core: @belisama/vue must stay free of lugos and AI SDKs',
      '@belisama/vue: src/A.vue imports openai: @belisama/vue must stay free of lugos and AI SDKs',
    ])
  })

  it('requires the @lugos/core peer of ai to be optional, and only src/lugos.ts to import it (ADR 0005, amendment 11)', () => {
    const aiGraph: Graph = {
      packages: {
        '@belisama/core': { belisama: [], external: [] },
        '@belisama/ai': { belisama: ['@belisama/core'], external: [], peer: ['@lugos/core'] },
      },
    }
    const ai = (manifest: WorkspacePackage['manifest'], files: WorkspacePackage['files']) => ({
      name: '@belisama/ai',
      manifest: {
        peerDependencies: { '@belisama/core': 'workspace:^', '@lugos/core': '^0.9.0' },
        ...manifest,
      },
      files,
    })
    const lugos = { path: 'src/lugos.ts', content: "import type { ModelPort } from '@lugos/core'" }
    const meta = { peerDependenciesMeta: { '@lugos/core': { optional: true } } }
    expect(checkGraph(aiGraph, [core(), ai(meta, [lugos])])).toEqual([])
    const violations = checkGraph(aiGraph, [
      core(),
      ai({}, [
        lugos,
        { path: 'src/index.ts', content: "export type { ModelPort } from '@lugos/core'" },
        { path: 'test/lugos.test.ts', content: "import type { ModelPort } from '@lugos/core'" },
      ]),
    ])
    expect(violations.map((v) => `${v.package}: ${v.reason}`)).toEqual([
      '@belisama/ai: @lugos/core must be an optional peer (peerDependenciesMeta), so that a host without lugos can install @belisama/ai',
      '@belisama/ai: src/index.ts imports @lugos/core: only src/lugos.ts, the ./lugos entry, may',
    ])
  })

  it('requires the @lugos/core peer of ai to be a caret range on the locked version (ADR 0005, amendment 11)', () => {
    const aiGraph: Graph = {
      packages: {
        '@belisama/core': { belisama: [], external: [] },
        '@belisama/ai': { belisama: ['@belisama/core'], external: [], peer: ['@lugos/core'] },
      },
    }
    const ai = (range: string): WorkspacePackage => ({
      name: '@belisama/ai',
      manifest: {
        peerDependencies: { '@belisama/core': 'workspace:^', '@lugos/core': range },
        peerDependenciesMeta: { '@lugos/core': { optional: true } },
      },
      files: [{ path: 'src/lugos.ts', content: "import type { ModelPort } from '@lugos/core'" }],
    })
    const locked = new Map([['@lugos/core', '0.10.0']])
    const reasons = (range: string, lock: ReadonlyMap<string, string> | undefined = locked) =>
      checkGraph(aiGraph, [core(), ai(range)], lock).map((v) => v.reason)
    expect(reasons('^0.10.0')).toEqual([])
    expect(reasons('>=0.9.0')).toEqual([
      '@lugos/core must be a caret range on the locked version, not ">=0.9.0"',
    ])
    expect(reasons('^0.9.0')).toEqual([
      '@lugos/core must start at the version locked in bun.lock, "^0.10.0", not "^0.9.0"',
    ])
    expect(reasons('^0.9.0', new Map())).toEqual(['@lugos/core is not locked in bun.lock'])
  })

  it('refuses an import of a package that is not an allowed edge', () => {
    const files = [{ path: 'src/index.ts', content: "export * from '@belisama/blocks'" }]
    expect(checkGraph(graph, [core({ files }), blocks()])).toEqual([
      {
        package: '@belisama/core',
        reason: 'src/index.ts imports @belisama/blocks, which is not an allowed edge',
      },
    ])
  })

  it('refuses a deep import that the target does not export', () => {
    const files = [
      { path: 'src/a.ts', content: "import { x } from '@belisama/core/src/internal.ts'" },
    ]
    expect(checkGraph(graph, [core(), blocks({ files })])).toEqual([
      {
        package: '@belisama/blocks',
        reason:
          'src/a.ts imports @belisama/core/src/internal.ts, which @belisama/core does not export',
      },
    ])
  })

  it('accepts a subpath that the target exports', () => {
    const manifest = { exports: { '.': './src/index.ts', './schema': './src/schema.ts' } }
    const files = [
      { path: 'test/a.test.ts', content: "const m = await import('@belisama/core/schema')" },
    ]
    expect(checkGraph(graph, [core({ manifest }), blocks({ files })])).toEqual([])
  })

  it('refuses a relative import that leaves its package', () => {
    const files = [{ path: 'src/a.ts', content: "import { x } from '../../core/src/index.ts'" }]
    expect(checkGraph(graph, [core(), blocks({ files })])).toEqual([
      {
        package: '@belisama/blocks',
        reason: 'src/a.ts imports ../../core/src/index.ts, outside its package',
      },
    ])
  })

  it('accepts a relative import inside its package', () => {
    const files = [{ path: 'test/a.test.ts', content: "import { x } from '../src/index.ts'" }]
    expect(checkGraph(graph, [core({ files })])).toEqual([])
  })

  it('ignores import-like text in comments and strings', () => {
    const files = [
      { path: 'src/a.ts', content: "// import x from 'openai'\nconst s = \"import('left-pad')\"" },
    ]
    expect(checkGraph(graph, [core({ files })])).toEqual([])
  })
})

describe('ProseMirror edges of blocks (ADR 0004, section 1)', () => {
  const withEdges: Graph = {
    packages: {
      ...graph.packages,
      '@belisama/blocks': {
        belisama: ['@belisama/core'],
        external: ['prosemirror-model', 'prosemirror-state'],
      },
    },
  }
  const pinnedCore = core({
    manifest: {
      exports: { '.': './src/index.ts' },
      dependencies: { 'prosemirror-model': '^1.25.13' },
    },
    files: [{ path: 'src/index.ts', content: "import 'prosemirror-model'" }],
  })
  const importing = (dependencies: Record<string, string>) =>
    blocks({
      manifest: { peerDependencies: { '@belisama/core': 'workspace:^' }, dependencies },
      files: [
        {
          path: 'src/a.ts',
          content: Object.keys(dependencies)
            .map((name) => `import '${name}'`)
            .join('\n'),
        },
      ],
    })

  it('FR-B1: accepts a prosemirror-* module with the range core declares', () => {
    expect(
      checkGraph(withEdges, [pinnedCore, importing({ 'prosemirror-model': '^1.25.13' })]),
    ).toEqual([])
  })

  it('FR-B1: refuses another range, or a module that core does not declare', () => {
    expect(
      checkGraph(withEdges, [pinnedCore, importing({ 'prosemirror-model': '^1.25.12' })]).map(
        (v) => v.reason,
      ),
    ).toEqual(['prosemirror-model must have the range core declares, "^1.25.13", not "^1.25.12"'])
    expect(
      checkGraph(withEdges, [pinnedCore, importing({ 'prosemirror-state': '^1.4.4' })]).map(
        (v) => v.reason,
      ),
    ).toEqual([
      'prosemirror-state must have the range core declares, but core does not depend on it',
    ])
  })

  it('FR-B1: refuses a third-party edge of blocks that is not a prosemirror-* module', () => {
    const odd: Graph = {
      packages: {
        ...graph.packages,
        '@belisama/blocks': { belisama: ['@belisama/core'], external: ['lodash'] },
      },
    }
    expect(validateGraph(odd).map((v) => v.reason)).toEqual([
      'the graph allows lodash, but blocks may only depend on prosemirror-* modules',
    ])
  })
})

describe('third-party imports in src', () => {
  it('refuses an import of a package that is not an allowed edge', () => {
    const files = [{ path: 'src/index.ts', content: "export * from 'zod'" }]
    expect(checkGraph(graph, [core({ files })])).toEqual([
      {
        package: '@belisama/core',
        reason: 'src/index.ts imports zod, which is not an allowed edge',
      },
    ])
  })

  it('refuses an allowed package that the manifest does not declare', () => {
    const files = [{ path: 'src/schema.ts', content: "import { Schema } from 'prosemirror-model'" }]
    expect(checkGraph(graph, [core({ files })])).toEqual([
      {
        package: '@belisama/core',
        reason: 'src/schema.ts imports prosemirror-model, which package.json does not declare',
      },
    ])
  })

  it('accepts an allowed, declared package and a declared peer', () => {
    const manifest = { exports: {}, dependencies: { 'prosemirror-model': '^1.25.13' } }
    const files = [{ path: 'src/schema.ts', content: "import { Schema } from 'prosemirror-model'" }]
    const vueFiles = [
      {
        path: 'src/Editor.vue',
        content: '<script setup lang="ts">\nimport { ref } from \'vue\'\n</script>',
      },
    ]
    expect(checkGraph(graph, [core({ manifest, files }), vue({ files: vueFiles })])).toEqual([])
  })

  it('FR-G4: refuses a third-party runtime dependency that is not a caret range on a version (ADR 0006)', () => {
    const files = [{ path: 'src/schema.ts', content: "import { Schema } from 'prosemirror-model'" }]
    for (const range of [
      '1.25.13',
      '~1.25.13',
      '>=1',
      '*',
      'latest',
      '1.x',
      '',
      '^1.25',
      '^1.25.13 || ^2',
    ]) {
      const manifest = { exports: {}, dependencies: { 'prosemirror-model': range } }
      expect(checkGraph(graph, [core({ manifest, files })]), range).toEqual([
        {
          package: '@belisama/core',
          reason: `prosemirror-model must be a caret range on the locked version, not ${JSON.stringify(range)}`,
        },
      ])
    }
  })

  it('FR-G4: with the lockfile, requires the locked version as the lower bound (ADR 0006)', () => {
    const files = [{ path: 'src/schema.ts', content: "import { Schema } from 'prosemirror-model'" }]
    const locked = new Map([['prosemirror-model', '1.25.13']])
    const check = (range: string, lock = locked) =>
      checkGraph(
        graph,
        [core({ manifest: { exports: {}, dependencies: { 'prosemirror-model': range } }, files })],
        lock,
      ).map((v) => v.reason)
    expect(check('^1.25.13')).toEqual([])
    expect(check('^1.25.12')).toEqual([
      'prosemirror-model must start at the version locked in bun.lock, "^1.25.13", not "^1.25.12"',
    ])
    expect(check('^1.25.13', new Map())).toEqual(['prosemirror-model is not locked in bun.lock'])
  })

  it('requires @belisama/* edges to be "workspace:^" peer dependencies (ADR 0006)', () => {
    const reasons = (manifest: WorkspacePackage['manifest']) =>
      checkGraph(graph, [core(), blocks({ manifest })]).map((v) => v.reason)
    expect(reasons({ dependencies: { '@belisama/core': 'workspace:*' } })).toEqual([
      '@belisama/core must be a peer dependency ("workspace:^"), not in dependencies',
    ])
    expect(reasons({ optionalDependencies: { '@belisama/core': 'workspace:^' } })).toEqual([
      '@belisama/core must be a peer dependency ("workspace:^"), not in optionalDependencies',
    ])
    expect(reasons({ peerDependencies: { '@belisama/core': 'workspace:*' } })).toEqual([
      '@belisama/core must be the peer range "workspace:^", not "workspace:*"',
    ])
  })

  it('FR-G4: refuses a declared third-party dependency that no published source imports', () => {
    const manifest = { exports: {}, dependencies: { 'prosemirror-model': '^1.25.13' } }
    const files = [
      { path: 'test/a.test.ts', content: "import { Schema } from 'prosemirror-model'" },
    ]
    expect(checkGraph(graph, [core({ manifest, files })])).toEqual([
      {
        package: '@belisama/core',
        reason: 'dependencies has prosemirror-model, which no file of src/ imports',
      },
    ])
  })

  it('leaves tests free to import the workspace dev tools and node modules', () => {
    const files = [
      {
        path: 'test/a.test.ts',
        content: "import { it } from 'vitest'\nimport { join } from 'node:path'",
      },
    ]
    expect(checkGraph(graph, [core({ files })])).toEqual([])
  })
})

describe('inputs', () => {
  it('recognises lugos and AI SDKs, not their look-alikes', () => {
    for (const name of ['@lugos/core', 'openai', 'ai', '@ai-sdk/openai', '@anthropic-ai/sdk']) {
      expect(isAiDependency(name), name).toBe(true)
    }
    for (const name of ['aim', 'prosemirror-model', '@lugosx/core', 'vue']) {
      expect(isAiDependency(name), name).toBe(false)
    }
  })

  it('reads imports only from the script blocks of a Vue component', () => {
    const sfc = `<template><p>import x from 'template'</p></template>
<script lang="ts">export { a } from './a.ts'</script>
<script setup lang="ts">import { ref } from 'vue'</script>`
    expect(specifiersOf('src/A.vue', sfc)).toEqual(['./a.ts', 'vue'])
  })
})

describe('scanWorkspace', () => {
  let root = ''
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('reads manifests and source files of packages/*', async () => {
    root = mkdtempSync(join(tmpdir(), 'belisama-deps-'))
    const put = (path: string, content: string) => {
      mkdirSync(join(root, path, '..'), { recursive: true })
      writeFileSync(join(root, path), content)
    }
    put('packages/core/package.json', '{"name":"@belisama/core","exports":{".":"./src/index.ts"}}')
    put('packages/core/src/index.ts', "export * from '../../blocks/src/index.ts'")
    put('packages/core/node_modules/x/index.ts', "import '../../../../outside'")

    const packages = await scanWorkspace(root)

    expect(checkGraph(graph, packages)).toEqual([
      {
        package: '@belisama/core',
        reason: 'src/index.ts imports ../../blocks/src/index.ts, outside its package',
      },
    ])
  })
})

describe('lockedVersions', () => {
  it('reads the version of each top-level package in bun.lock, not nested copies', () => {
    const lock = `{
  "lockfileVersion": 1,
  "workspaces": { "": { "name": "w" } },
  "packages": {
    "@biomejs/biome": ["@biomejs/biome@2.6.9", "", {}, "sha512-a"],
    "prosemirror-model": ["prosemirror-model@1.25.13", "", { "dependencies": { "orderedmap": "^2.0.0" } }, "sha512-b"],
    "@belisama/core": ["@belisama/core@workspace:packages/core"],
    "markdown-it/argparse": ["argparse@2.0.1", "", {}, "sha512-c"],
  }
}
`
    expect([...lockedVersions(lock)]).toEqual([
      ['@biomejs/biome', '2.6.9'],
      ['prosemirror-model', '1.25.13'],
    ])
  })
})

describe('lugosCycles (ADR 0005, amendment 11: lugos never depends on belisama)', () => {
  it('names each locked @lugos/* package that lists an @belisama/* package, in any dependency field', () => {
    const lock = [
      '{',
      '  "packages": {',
      '    "@lugos/core": ["@lugos/core@0.9.0", "", { "dependencies": { "@standard-schema/spec": "1.1.0" } }, "sha512-a"],',
      '    "@lugos/hitl": ["@lugos/hitl@0.9.0", "", { "peerDependencies": { "@belisama/core": "^0.1.0" } }, "sha512-b"],',
      '    "@lugos/x/@belisama/ai": ["@belisama/ai@0.1.0", "", {}, "sha512-c"],',
      '    "other": ["other@1.0.0", "", { "dependencies": { "@belisama/core": "^0.1.0" } }, "sha512-d"],',
      '  }',
      '}',
    ].join('\n')
    expect(lugosCycles(lock)).toEqual([
      {
        package: '@lugos/hitl',
        reason: 'lists @belisama/core: lugos must never depend on belisama',
      },
      { package: '@lugos/x', reason: 'lists @belisama/ai: lugos must never depend on belisama' },
    ])
  })

  it('finds none in the repository lockfile', () => {
    const root = resolve(import.meta.dirname, '../..')
    const lock = readFileSync(join(root, 'bun.lock'), 'utf8')
    expect(lockedVersions(lock).get('@lugos/core')).toBe('0.9.0')
    expect(lugosCycles(lock)).toEqual([])
  })
})
