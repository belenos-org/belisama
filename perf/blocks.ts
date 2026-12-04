// SPDX-License-Identifier: CECILL-C
// The baseline's minimal host of core and blocks (scripts/perf.ts): `blocks()` without pickers,
// and the shared article with a quote and a code block.
import { blocks } from '@belisama/blocks'
import { createEditor, type NodeJSON } from '@belisama/core'
import { article, menuRenderer, mountPoints } from './lib/host.ts'

const text = (value: string): NodeJSON => ({ type: 'text', text: value })
const EXTRA: NodeJSON[] = [
  {
    type: 'quote',
    content: [
      {
        type: 'quote_body',
        attrs: { cite: null },
        content: [{ type: 'paragraph', content: [text('Free software is a matter of liberty.')] }],
      },
      { type: 'quote_attribution', content: [text('A familiar saying')] },
    ],
  },
  {
    type: 'code_block',
    attrs: { language: 'ts' },
    content: [text("const greet = (name: string) => 'Hello, ' + name")],
  },
]

const { mount, layer } = mountPoints()
createEditor({
  mount,
  content: article(EXTRA),
  extensions: blocks(),
  onMenu: menuRenderer(layer),
})
