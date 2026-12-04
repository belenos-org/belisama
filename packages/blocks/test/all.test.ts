// SPDX-License-Identifier: CECILL-C
// `blocks(options)` (ADR 0004, section 1): the four blocks at once, with shared strings and ports.
import { afterEach, describe, expect, it } from 'vitest'
import { type BlockStrings, blocks, defaultBlockStrings } from '../src/index.ts'
import './support/dom.ts' // first: the DOM globals exist before ProseMirror
import { closeAll, doc, open, p, type } from './support/editing.ts'

afterEach(closeAll)

describe('blocks()', () => {
  it('FR-B3: registers the five blocks, with the strings and pickers given once', () => {
    const strings = Object.fromEntries(
      Object.entries(defaultBlockStrings).map(([key, value], index) => [
        key,
        typeof value === 'function' ? () => `[s${index}]` : `[s${index}]`,
      ]),
    ) as unknown as BlockStrings
    const editor = open(doc(p('')), {
      extensions: blocks({ strings, pickImages: async () => [], pickEmbed: async () => null }),
    })
    const nodes = Object.keys(editor.view.state.schema.nodes)
    for (const name of [
      'figure',
      'gallery',
      'quote',
      'quote_body',
      'quote_attribution',
      'embed',
      'code_block',
    ]) {
      expect(nodes).toContain(name)
    }
    type(editor, '/')
    const items = editor.menu.state().items
    const ids = items.map((item) => item.id)
    for (const id of ['image', 'gallery', 'quote', 'embed', 'code-block']) expect(ids).toContain(id)
    const labels = items.map((item) => item.label)
    for (const value of Object.values(defaultBlockStrings)) expect(labels).not.toContain(value)
  })

  it('FR-B1: without pickers, the blocks register with no picker entry', () => {
    const editor = open(doc(p('')), { extensions: blocks() })
    type(editor, '/')
    const ids = editor.menu.state().items.map((item) => item.id)
    expect(ids).toContain('quote')
    for (const id of ['image', 'gallery', 'embed']) expect(ids).not.toContain(id)
  })
})
