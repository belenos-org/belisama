// SPDX-License-Identifier: CECILL-C
// M6-T26 (ADR 0010, sections 1 and 7): prosemirror-tables, the dependency that ADR 0010 adds, is
// declared, locked once, free and listed, and imported by ./tables only; @belisama/core/tables is
// exported, and its sources name no network API.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lockedVersions, specifiersOf } from '../lib/deps.ts'
import { networkApis } from '../lib/size.ts'

const root = resolve(import.meta.dirname, '../..')
const src = join(root, 'packages/core/src')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const NAME = 'prosemirror-tables'

/** The module and the core modules it imports, transitively. */
function modulesOf(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const specifier of specifiersOf(file, readFileSync(join(src, file), 'utf8'))) {
    if (specifier.startsWith('./')) modulesOf(specifier.slice(2), seen)
  }
  return seen
}

describe('M6-T26-9: prosemirror-tables', () => {
  it('M6-T26-9: is declared ^1.8.5 by core, locked at 1.8.5 once, MIT and listed in dependency-graph.json', () => {
    const manifest = JSON.parse(read('packages/core/package.json'))
    expect(manifest.dependencies[NAME]).toBe('^1.8.5')
    const lock = read('bun.lock')
    expect(lockedVersions(lock).get(NAME)).toBe('1.8.5')
    // One copy, and its ProseMirror dependencies resolve to the copies core already uses.
    // A nested copy would be locked as "<parent>/prosemirror-<module>".
    for (const module of ['tables', 'model', 'state', 'view', 'transform', 'keymap']) {
      const copies = new RegExp(`"(?:[^"]*/)?prosemirror-${module}": \\[`, 'g')
      expect([module, lock.match(copies)?.length]).toEqual([module, 1])
    }
    const installed = JSON.parse(read(`packages/core/node_modules/${NAME}/package.json`))
    expect([installed.version, installed.license]).toEqual(['1.8.5', 'MIT'])
    const graph = JSON.parse(read('dependency-graph.json'))
    expect(graph.packages['@belisama/core'].external).toContain(NAME)
    for (const name of ['@belisama/blocks', '@belisama/vue', '@belisama/ai']) {
      expect(graph.packages[name]?.external ?? []).not.toContain(NAME)
    }
  })

  it('M6-T26-9: is imported only by tables.ts', () => {
    const importers = readdirSync(src)
      .filter((file) => file.endsWith('.ts'))
      .filter((file) => specifiersOf(file, readFileSync(join(src, file), 'utf8')).includes(NAME))
    expect(importers).toEqual(['tables.ts'])
  })
})

describe('M6-T26-9: the tables entry', () => {
  it('M6-T26-9: is exported, and its sources name no network API', () => {
    const manifest = JSON.parse(read('packages/core/package.json'))
    expect(manifest.exports['./tables']).toEqual({
      types: './dist/tables.d.ts',
      default: './dist/tables.js',
    })
    const modules = [...modulesOf('tables.ts')]
    expect(modules).toContain('paste.ts')
    for (const file of modules) {
      const source = readFileSync(join(src, file), 'utf8')
      expect([file, networkApis(source)]).toEqual([file, []])
    }
  })
})
