// SPDX-License-Identifier: CECILL-C
// NFR-S4 (M5 specification): prosemirror-changeset, the one dependency that ADR 0005 (section 8)
// adds, checked on the repository itself: declared, locked, free, listed and used by ./suggestions only.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lockedVersions, specifiersOf } from '../lib/deps.ts'

const root = resolve(import.meta.dirname, '../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const NAME = 'prosemirror-changeset'

describe('NFR-S4: prosemirror-changeset', () => {
  it('NFR-S4: is declared ^2.4.6 by core, locked at 2.4.6, MIT and listed in dependency-graph.json', () => {
    const manifest = JSON.parse(read('packages/core/package.json'))
    expect(manifest.dependencies[NAME]).toBe('^2.4.6')
    expect(lockedVersions(read('bun.lock')).get(NAME)).toBe('2.4.6')
    const installed = JSON.parse(read(`packages/core/node_modules/${NAME}/package.json`))
    expect([installed.version, installed.license]).toEqual(['2.4.6', 'MIT'])
    const graph = JSON.parse(read('dependency-graph.json'))
    expect(graph.packages['@belisama/core'].external).toContain(NAME)
    for (const name of ['@belisama/blocks', '@belisama/vue']) {
      expect(graph.packages[name]?.external ?? []).not.toContain(NAME)
    }
  })

  it('NFR-S4: is imported only by the modules of ./suggestions', () => {
    const sources = readdirSync(join(root, 'packages/core/src')).filter((file) =>
      file.endsWith('.ts'),
    )
    const importers = sources.filter((file) =>
      specifiersOf(file, read(`packages/core/src/${file}`)).includes(NAME),
    )
    expect(importers.length).toBeGreaterThan(0)
    for (const file of importers) expect(file).toMatch(/^suggestions?(-[a-z]+)?\.ts$/)
  })
})
