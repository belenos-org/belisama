// SPDX-License-Identifier: CECILL-C
// M6-T15-6 (ADR 0009, sections 7 and 8): @belisama/core/files is exported, and its sources name
// no network API and create no object URL; the size check measures it within its own budgets.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { specifiersOf } from '../lib/deps.ts'
import { networkApis } from '../lib/size.ts'

const src = resolve(import.meta.dirname, '../../packages/core/src')

/** The module and the core modules it imports, transitively. */
function modulesOf(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const specifier of specifiersOf(file, readFileSync(join(src, file), 'utf8'))) {
    if (specifier.startsWith('./')) modulesOf(specifier.slice(2), seen)
  }
  return seen
}

describe('M6-T15-6: the files entry', () => {
  it('M6-T15-6: is exported, and its sources name no network API nor object URL', () => {
    const manifest = JSON.parse(readFileSync(resolve(src, '../package.json'), 'utf8'))
    expect(manifest.exports['./files']).toEqual({
      types: './dist/files.d.ts',
      default: './dist/files.js',
    })
    const modules = [...modulesOf('files.ts')]
    expect(modules).toContain('runner.ts')
    for (const file of modules) {
      const source = readFileSync(join(src, file), 'utf8')
      expect([file, networkApis(source), /createObjectURL|FileReader/.test(source)]).toEqual([
        file,
        [],
        false,
      ])
    }
  })
})
