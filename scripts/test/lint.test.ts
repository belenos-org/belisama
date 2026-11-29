// SPDX-License-Identifier: CECILL-C
// The Biome rules of ADR 0001, section 6, checked on planted files in a temporary copy of the
// repository's configuration: no Node.js module and no framework import in core and blocks,
// no explicit any in package sources.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '../..')
const BIOME = join(ROOT, 'node_modules/@biomejs/biome/bin/biome')
const HEADER = '// SPDX-License-Identifier: CECILL-C\n'

type Diagnostic = { severity: string; category: string; location: { path: string } }

let root = ''
afterEach(() => rmSync(root, { recursive: true, force: true }))

/** Lints planted files with the repository's biome.json and returns `path rule` pairs for errors. */
function lint(files: Record<string, string>): string[] {
  root = mkdtempSync(join(tmpdir(), 'belisama-lint-'))
  const config = JSON.parse(readFileSync(join(ROOT, 'biome.json'), 'utf8'))
  delete config.$schema
  config.vcs.enabled = false
  writeFileSync(join(root, 'biome.json'), JSON.stringify(config))
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), HEADER + content)
  }
  const result = spawnSync(process.execPath, [BIOME, 'lint', '--reporter=json', '.'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  })
  const report = JSON.parse(result.stdout) as { diagnostics: Diagnostic[] }
  return report.diagnostics
    .filter(({ severity }) => severity === 'error')
    .map(({ category, location }) => `${location.path} ${category.replace(/^lint\/\w+\//, '')}`)
    .sort()
}

describe('framework-agnostic core and blocks', () => {
  it('refuses Vue and React imports in core and blocks', () => {
    expect(
      lint({
        'packages/core/src/a.ts': "import { ref } from 'vue'\nexport const a = ref\n",
        'packages/core/test/b.test.ts': "import * as r from '@vue/reactivity'\nexport { r }\n",
        'packages/blocks/src/c.ts': "import React from 'react'\nexport const c = React\n",
        'packages/blocks/src/d.ts': "import * as d from 'react-dom/client'\nexport { d }\n",
      }),
    ).toEqual([
      'packages/blocks/src/c.ts noRestrictedImports',
      'packages/blocks/src/d.ts noRestrictedImports',
      'packages/core/src/a.ts noRestrictedImports',
      'packages/core/test/b.test.ts noRestrictedImports',
    ])
  })

  it('refuses Node.js modules in core and blocks', () => {
    expect(
      lint({
        'packages/core/src/a.ts': "import { join } from 'node:path'\nexport const a = join\n",
        'packages/blocks/src/b.ts': "import { readFile } from 'fs'\nexport const b = readFile\n",
      }),
    ).toEqual([
      'packages/blocks/src/b.ts noNodejsModules',
      'packages/core/src/a.ts noNodejsModules',
    ])
  })

  it('leaves the Vue adapter free to import vue', () => {
    expect(
      lint({ 'packages/vue/src/a.ts': "import { ref } from 'vue'\nexport const a = ref\n" }),
    ).toEqual([])
  })
})

describe('typed package sources', () => {
  it('refuses an explicit any in any package source, not in tests', () => {
    expect(
      lint({
        'packages/core/src/a.ts': 'export const a = (x: any) => x\n',
        'packages/vue/src/b.ts': 'export const b = (x: any) => x\n',
        'packages/core/test/c.test.ts': 'export const c = (x: any) => x\n',
      }),
    ).toEqual(['packages/core/src/a.ts noExplicitAny', 'packages/vue/src/b.ts noExplicitAny'])
  })

  it('accepts clean sources', () => {
    expect(lint({ 'packages/core/src/a.ts': 'export const a = (x: unknown) => x\n' })).toEqual([])
  })
})

describe('no network globals in core, blocks and vue sources', () => {
  it('refuses fetch, XMLHttpRequest, WebSocket, EventSource and WebTransport', () => {
    expect(
      lint({
        'packages/core/src/a.ts': "export const a = () => fetch('/x')\n",
        'packages/blocks/src/b.ts': 'export const b = () => new XMLHttpRequest()\n',
        'packages/vue/src/c.ts': "export const c = () => new WebSocket('wss://x')\n",
        'packages/core/src/d.ts': "export const d = () => new EventSource('/e')\n",
        'packages/core/src/e.ts': "export const e = () => new WebTransport('https://x')\n",
      }),
    ).toEqual([
      'packages/blocks/src/b.ts noRestrictedGlobals',
      'packages/core/src/a.ts noRestrictedGlobals',
      'packages/core/src/d.ts noRestrictedGlobals',
      'packages/core/src/e.ts noRestrictedGlobals',
      'packages/vue/src/c.ts noRestrictedGlobals',
    ])
  })

  it('leaves member access to the network check (scripts/check-network.ts)', () => {
    expect(
      lint({ 'packages/core/src/a.ts': "export const a = () => navigator.sendBeacon('/b')\n" }),
    ).toEqual([])
  })
})

describe('the M0 spike variants follow the rules of core', () => {
  it('refuses framework and Node.js imports, explicit any and network globals', () => {
    expect(
      lint({
        'spikes/prosemirror-direct/src/a.ts': "import { ref } from 'vue'\nexport const a = ref\n",
        'spikes/tiptap-core/src/b.ts': "import { join } from 'node:path'\nexport const b = join\n",
        'spikes/tiptap-core/src/c.ts': 'export const c = (x: any) => x\n',
        'spikes/prosemirror-direct/demo/d.ts': "export const d = () => fetch('/x')\n",
      }),
    ).toEqual([
      'spikes/prosemirror-direct/demo/d.ts noRestrictedGlobals',
      'spikes/prosemirror-direct/src/a.ts noRestrictedImports',
      'spikes/tiptap-core/src/b.ts noNodejsModules',
      'spikes/tiptap-core/src/c.ts noExplicitAny',
    ])
  })
})
