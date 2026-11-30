// SPDX-License-Identifier: CECILL-C
// Measurements first written for the M0 spike: code lines per feature.
import { describe, expect, it } from 'vitest'
import { countCodeLines } from '../lib/metrics.ts'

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
