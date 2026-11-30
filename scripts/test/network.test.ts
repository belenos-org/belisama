// SPDX-License-Identifier: CECILL-C
// No network API in the sources of core, blocks and vue (ADR 0001, section 6).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkNetwork, scanNetwork } from '../lib/network.ts'

const reasons = (content: string, path = 'packages/core/src/a.ts') =>
  checkNetwork(path, content).map(({ line, reason }) => `${line}: ${reason}`)

describe('checkNetwork', () => {
  it('refuses every network API, bare or as a member', () => {
    const source = [
      "await fetch('https://example.org')",
      'const x = new XMLHttpRequest()',
      "const s = new window.WebSocket('wss://example.org')",
      "const e = new EventSource('/events')",
      "navigator.sendBeacon('/b', 'data')",
      "const t = new WebTransport('https://example.org')",
      'const f = globalThis.fetch',
    ].join('\n')
    expect(reasons(source)).toEqual([
      '1: uses the network API fetch',
      '2: uses the network API XMLHttpRequest',
      '3: uses the network API WebSocket',
      '4: uses the network API EventSource',
      '5: uses the network API sendBeacon',
      '6: uses the network API WebTransport',
      '7: uses the network API fetch',
    ])
  })

  it('refuses a computed access by name', () => {
    expect(
      reasons('const f = globalThis[\'fetch\']\nReflect.get(navigator, "sendBeacon")'),
    ).toEqual(['1: uses the network API fetch', '2: uses the network API sendBeacon'])
  })

  it('refuses a remote or computed dynamic import', () => {
    const source = [
      "await import('https://cdn.example.org/m.js')",
      "await import('//cdn.example.org/m.js')",
      'await import(specifier)',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: planted source with a template literal
      'await import(`./${name}.ts`)',
    ].join('\n')
    expect(reasons(source)).toEqual([
      '1: dynamic import of a remote module: https://cdn.example.org/m.js',
      '2: dynamic import of a remote module: //cdn.example.org/m.js',
      '3: dynamic import with a computed specifier',
      '4: dynamic import with a computed specifier',
    ])
  })

  it('accepts a local dynamic import, import.meta, comments and look-alike names', () => {
    const source = [
      "const m = await import('./local.ts')",
      'const u = import.meta.url',
      '// fetch the document from the application, never from here',
      "/* new WebSocket('wss://x') */",
      'const prefetch = 1, fetched = 2, refetch = { fetchLater: 3 }',
      "const label = 'Fetch the latest version'",
    ].join('\n')
    expect(reasons(source)).toEqual([])
  })

  it('reads only the script blocks of a Vue component, with their lines', () => {
    const sfc = [
      '<template>',
      '  <p>fetch</p>',
      '</template>',
      '<script setup lang="ts">',
      "fetch('/x')",
      '</script>',
    ].join('\n')
    expect(reasons(sfc, 'packages/vue/src/A.vue')).toEqual(['5: uses the network API fetch'])
  })
})

describe('scanNetwork', () => {
  let root = ''
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('checks the sources and demo pages of core, blocks, vue and the spike variants only', async () => {
    root = mkdtempSync(join(tmpdir(), 'belisama-network-'))
    const put = (path: string, content: string) => {
      mkdirSync(join(root, path, '..'), { recursive: true })
      writeFileSync(join(root, path), content)
    }
    put('packages/core/src/planted.ts', "export const get = () => fetch('/x')\n")
    put('packages/core/src/nested/ok.ts', 'export const ok = 1\n')
    put('packages/blocks/src/planted.ts', "navigator.sendBeacon('/b')\n")
    put('packages/vue/src/Planted.vue', "<script setup>\nnew WebSocket('wss://x')\n</script>\n")
    put('packages/core/demo/main.ts', 'new XMLHttpRequest()\n')
    put('packages/core/test/a.test.ts', "fetch('/allowed-in-tests-by-this-check')\n")
    put('packages/other/src/a.ts', "fetch('/not-a-network-free-package')\n")
    put('scripts/a.ts', "fetch('/tooling')\n")
    put('spikes/variant/src/a.ts', "export const get = () => fetch('/x')\n")
    put('spikes/variant/demo/main.ts', "new EventSource('/events')\n")
    put('spikes/variant/test/a.test.ts', "fetch('/allowed-in-spike-tests')\n")

    const violations = await scanNetwork(root)

    expect(violations.map(({ path, line }) => `${path}:${line}`)).toEqual([
      'packages/core/src/planted.ts:1',
      'packages/core/demo/main.ts:1',
      'packages/blocks/src/planted.ts:1',
      'packages/vue/src/Planted.vue:2',
      'spikes/variant/src/a.ts:1',
      'spikes/variant/demo/main.ts:1',
    ])
  })
})
