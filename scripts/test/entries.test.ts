// SPDX-License-Identifier: CECILL-C
// FR-G1: importing an entry point of core has no side effect. Each entry is imported by package
// name (the built dist, as a host imports it: build first) in a child process with a fresh DOM,
// so that no other test has loaded it first. It lives with the tooling tests because it needs
// node:* modules, which core's own tests may not import. The stylesheet entry is checked
// statically (FR-Y1).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../packages/core')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
  exports: Record<string, string | { default?: string }>
}
const entries = Object.entries(manifest.exports)
  .filter(([, target]) => (typeof target === 'string' ? target : target.default)?.endsWith('.js'))
  .map(([name]) => `@belisama/core${name.slice(1)}`)

describe('entry points', () => {
  it('lists at least the main entry', () => {
    expect(entries).toContain('@belisama/core')
  })

  for (const specifier of entries) {
    it(`FR-G1: importing ${specifier} adds no global, starts no timer, registers no listener and leaves the DOM unchanged`, () => {
      const output = execFileSync(
        process.execPath,
        [resolve(import.meta.dirname, 'support/import-probe.ts'), specifier],
        { cwd: root, encoding: 'utf8' },
      )
      expect(JSON.parse(output.trim().split('\n').at(-1) ?? '{}')).toEqual({
        addedGlobals: [],
        calls: [],
        domChanged: false,
      })
    })
  }
})
