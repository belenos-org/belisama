// SPDX-License-Identifier: CECILL-C
// M6-T11-7 (ADR 0009, sections 1 and 8): @belisama/core/block-actions is exported, and its
// sources name no network API; the size check measures it within its own budgets.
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

describe('M6-T11-7: the block-actions entry', () => {
  it('M6-T11-7: is exported, and its sources name no network API', () => {
    const manifest = JSON.parse(readFileSync(resolve(src, '../package.json'), 'utf8'))
    expect(manifest.exports['./block-actions']).toEqual({
      types: './dist/block-actions.d.ts',
      default: './dist/block-actions.js',
    })
    const modules = [...modulesOf('block-actions.ts')]
    expect(modules).toContain('runner.ts')
    for (const file of modules) {
      expect([file, networkApis(readFileSync(join(src, file), 'utf8'))]).toEqual([file, []])
    }
  })
})
