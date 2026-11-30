// SPDX-License-Identifier: CECILL-C
// FR-G1: importing an entry point of core has no side effect. Each entry is imported by package
// name (the built dist, as a host imports it: build first) in a child process with a fresh DOM,
// so that no other test has loaded it first. It lives with the tooling tests because it needs
// node:* modules, which core's own tests may not import. The stylesheet entry is checked
// statically (FR-Y1).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../packages/core')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
  exports: Record<string, string | { default?: string }>
}
const entries = Object.entries(manifest.exports)
  .filter(([, target]) => (typeof target === 'string' ? target : target.default)?.endsWith('.js'))
  .map(([name]) => `@belisama/core${name.slice(1)}`)

type ProbeResult = {
  addedGlobals: string[]
  addedWindowProperties: string[]
  patchedPrototypes: string[]
  calls: string[]
  domChanged: boolean
}

const CLEAN: ProbeResult = {
  addedGlobals: [],
  addedWindowProperties: [],
  patchedPrototypes: [],
  calls: [],
  domChanged: false,
}

/** Runs the import probe on `specifier` in a child process of the same runtime. */
const probe = (specifier: string): unknown => {
  const output = execFileSync(
    process.execPath,
    [resolve(import.meta.dirname, 'support/import-probe.ts'), specifier],
    { cwd: root, encoding: 'utf8' },
  )
  return JSON.parse(output.trim().split('\n').at(-1) ?? '{}')
}

describe('entry points', () => {
  it('lists at least the main entry', () => {
    expect(entries).toContain('@belisama/core')
  })

  for (const specifier of entries) {
    it(`FR-G1: importing ${specifier} adds no global, patches no prototype, starts no timer, registers no listener and leaves the DOM unchanged`, () => {
      expect(probe(specifier)).toEqual(CLEAN)
    })
  }
})

describe('the import probe', () => {
  const directory = mkdtempSync(join(tmpdir(), 'belisama-probe-'))
  afterAll(() => rmSync(directory, { recursive: true, force: true }))

  /** Writes a module with one planted side effect and returns its path. */
  const plant = (name: string, code: string): string => {
    const path = join(directory, `${name}.mjs`)
    writeFileSync(path, `// SPDX-License-Identifier: CECILL-C\n${code}\n`)
    return path
  }

  const planted: Array<[string, string, Partial<ProbeResult>]> = [
    [
      'a listener on document',
      "document.addEventListener('click', () => {})",
      { calls: ['addEventListener'] },
    ],
    [
      'a listener on window',
      "window.addEventListener('resize', () => {})",
      { calls: ['addEventListener'] },
    ],
    [
      'a listener on an element',
      "document.body.addEventListener('input', () => {})",
      { calls: ['addEventListener'] },
    ],
    ['a global on globalThis', 'globalThis.planted = 1', { addedGlobals: ['planted'] }],
    [
      'a symbol on globalThis',
      "globalThis[Symbol.for('planted')] = 1",
      { addedGlobals: ['Symbol(planted)'] },
    ],
    ['a global on window', 'window.planted = 1', { addedWindowProperties: ['planted'] }],
    [
      'a patched prototype',
      'HTMLElement.prototype.planted = 1',
      { patchedPrototypes: ['HTMLElement'] },
    ],
    ['a timer', 'setTimeout(() => {}, 1)', { calls: ['setTimeout'] }],
    ['a DOM change', "document.body.append(document.createElement('div'))", { domChanged: true }],
  ]
  for (const [name, code, expected] of planted) {
    it(`FR-G1: detects ${name}`, () => {
      expect(probe(plant(name.replaceAll(' ', '-'), code))).toEqual({ ...CLEAN, ...expected })
    })
  }
})
