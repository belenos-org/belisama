// SPDX-License-Identifier: CECILL-C
// Measurements of the M0 spike: code lines per feature and dependency closures.
import { describe, expect, it } from 'vitest'
import { countCodeLines, dependencyClosure, parseBunLock } from '../lib/metrics.ts'

describe('countCodeLines', () => {
  it('leaves out blank and comment lines, and assigns lines to the marker above them', () => {
    const source = [
      '// SPDX-License-Identifier: CECILL-C',
      "import { a } from './a.ts'",
      '',
      '/** A comment',
      ' * on two lines. */',
      '// feature: links',
      'export const b = a + 1 // trailing comment',
      '// feature: figure',
      'export const c = `one',
      'two`',
      "export const d = 'x'",
    ].join('\n')
    expect(countCodeLines(source)).toEqual({
      total: 5,
      byFeature: { assembly: 1, links: 1, figure: 3 },
    })
  })
})

describe('dependencyClosure', () => {
  const lock = parseBunLock(`{
    "lockfileVersion": 1,
    "workspaces": {
      "": { "devDependencies": { "dev": "1.0.0" } },
      "spikes/a": { "name": "a", "dependencies": { "x": "1.0.0" } },
    },
    "packages": {
      "a": ["a@workspace:spikes/a"],
      "dev": ["dev@1.0.0", "", {}, "sha"],
      "x": ["x@1.0.0", "", { "dependencies": { "y": "^2" }, "peerDependencies": { "z": "1" } }, "sha"],
      "x/y": ["y@2.0.0", "", {}, "sha"],
      "y": ["y@1.0.0", "", {}, "sha"],
      "z": ["z@1.0.0", "", { "dependencies": { "y": "^1" } }, "sha"],
    },
  }`)

  it('follows dependencies and peers, with nested versions, and leaves out dev tools', () => {
    expect(dependencyClosure(lock, 'spikes/a')).toEqual([
      'x@1.0.0',
      'y@1.0.0',
      'y@2.0.0',
      'z@1.0.0',
    ])
  })

  it('is empty for an unknown workspace', () => {
    expect(dependencyClosure(lock, 'spikes/none')).toEqual([])
  })
})
